-- FH-050S: a finished run keeps collecting stops (owner ruling, Daniel 2026-11-29: "Finished, keep
-- collecting stops", ADR-1992).
--
-- Before: hunt_claim_apply and hunt_claim_review refused any run that was not active. Since FH-050 a
-- run is marked completed the moment its finish rule is met, so a player who finished a 3 of 5
-- Passport could not check in at stops 4 and 5, and a visit held for review could not be approved
-- once the run had finished. After: both commands accept a run that is active or completed. A
-- withdrawn or expired run is refused as before.
--
-- Only that one check changes in each function. Neither function writes hunt_runs.state or
-- completed_at, so a credit after the finish leaves the finish exactly as it was. Everything else in
-- hunt_claim_apply is as in 20270346640000, and everything else in hunt_claim_review is as in
-- 20270346038000. hunt_team_claim_apply calls hunt_claim_apply and needs no change. Dark: no path
-- calls either function until HUNTS_CLAIMS_ENABLED is on.
--
-- Idempotent (create or replace). ROLLBACK: re-run the hunt_claim_apply definition from
-- 20270346640000_hunt_claim_choice_group.sql and the hunt_claim_review definition from
-- 20270346038000_hunt_staff_review.sql.

begin;

create or replace function public.hunt_claim_apply(
  p_actor uuid,
  p_run_id uuid,
  p_mission_key text,
  p_placement_id uuid,
  p_evidence_id text,
  p_assurance text,
  p_idempotency_key text,
  p_request_hash text,
  p_expected_progress_count integer default null
)
returns jsonb
language plpgsql
set search_path to 'public', 'pg_temp'
as $$
declare
  run public.hunt_runs%rowtype;
  h public.hunts%rowtype;
  v public.hunt_versions%rowtype;
  m public.hunt_missions%rowtype;
  stored public.hunt_command_keys%rowtype;
  claim_id uuid;
  rank_have integer;
  rank_need integer;
  answer jsonb;
  progress_total integer;
  hold_ok boolean := false;
  venue uuid;
  held_id uuid;
  replaced_at timestamptz;
  in_grace boolean := false;
begin
  if p_actor is null or p_run_id is null or p_placement_id is null
     or p_mission_key is null or p_evidence_id is null or p_assurance is null
     or p_idempotency_key is null or p_request_hash is null then
    raise exception 'hunt_claim_apply needs an actor, run, mission, placement, evidence, assurance, key and request hash' using errcode = '22023';
  end if;
  if p_assurance not in ('none', 'signed_node', 'staff', 'event_door') then
    raise exception 'unknown assurance %', p_assurance using errcode = '22023';
  end if;

  -- Serialise retries of one command: the second caller waits here, then reads the stored answer.
  perform pg_advisory_xact_lock(hashtextextended(p_actor::text || ':claim_apply:' || p_idempotency_key, 0));

  select * into stored from public.hunt_command_keys
   where actor_profile_id = p_actor and action = 'claim_apply' and idempotency_key = p_idempotency_key;
  if found then
    if stored.request_hash <> p_request_hash then
      return jsonb_build_object('result', 'key_conflict');
    end if;
    return coalesce(stored.response_ref, jsonb_build_object('result', 'credited')) || jsonb_build_object('replayed', true);
  end if;

  select * into run from public.hunt_runs
   where id = p_run_id and subject_profile_id = p_actor
   for update;
  if not found then
    return jsonb_build_object('result', 'run_not_found');
  end if;
  -- FH-050S (owner ruling 2026-11-29, "Finished, keep collecting stops"): a finished run may still
  -- credit a stop it has not credited. A withdrawn or expired run is refused as before.
  if run.state not in ('active', 'completed') then
    return jsonb_build_object('result', 'run_not_active');
  end if;

  -- FH-049T: the caller evaluated prerequisites against a snapshot of this run's progress. The run
  -- row is locked, so the total below cannot move before this transaction ends; a different total
  -- means the snapshot is stale, and nothing is credited or written. Null keeps the FH-010 behaviour.
  if p_expected_progress_count is not null then
    select count(*)::integer into progress_total from public.hunt_progress where run_id = run.id;
    if progress_total <> p_expected_progress_count then
      return jsonb_build_object('result', 'stale_progress');
    end if;
  end if;

  select * into h from public.hunts where id = run.hunt_id;
  if h.status <> 'live' then
    return jsonb_build_object('result', 'hunt_not_live');
  end if;
  select * into v from public.hunt_versions where id = run.version_id;
  -- FH-044S (owner ruling 2026-11-16): a run on an edition that a newer one replaced may finish on
  -- its own edition for 7 days from the release that replaced it, then it is a record. The release
  -- time is the first later edition's published_at, so a second release inside the week does not
  -- restart the clock.
  if h.current_version_id is distinct from run.version_id then
    select min(nv.published_at) into replaced_at
      from public.hunt_versions nv
     where nv.hunt_id = run.hunt_id and nv.version_no > v.version_no and nv.published_at is not null;
    if v.status <> 'superseded' or replaced_at is null or now() >= replaced_at + interval '7 days' then
      return jsonb_build_object('result', 'version_superseded');
    end if;
    in_grace := true;
  end if;

  if (v.status <> 'published' and not in_grace)
     or (v.starts_at is not null and now() < v.starts_at)
     or (v.ends_at is not null and now() >= v.ends_at) then
    return jsonb_build_object('result', 'outside_window');
  end if;

  select * into m from public.hunt_missions where version_id = run.version_id and mission_key = p_mission_key;
  if not found then
    return jsonb_build_object('result', 'mission_not_found');
  end if;
  if (m.opens_at is not null and now() < m.opens_at) or (m.closes_at is not null and now() >= m.closes_at) then
    return jsonb_build_object('result', 'mission_closed');
  end if;

  if not exists (
    select 1
      from public.hunt_mission_placements mp
      join public.hunt_placements p on p.id = mp.placement_id and p.hunt_id = mp.hunt_id
     where mp.version_id = run.version_id and mp.mission_key = p_mission_key
       and mp.placement_id = p_placement_id and p.revoked_at is null
  ) then
    return jsonb_build_object('result', 'placement_not_valid');
  end if;

  -- FH-029: live partner state. When the binding names a venue Space and that Space has a partner row
  -- on this Hunt, the row must be in force right now: accepted, effective and not revoked. A venue that
  -- withdrew, was suspended, declined, or has not answered its invite gets no new proof. A venue with
  -- no partner row at all is unchanged here (publish refuses it, lib/hunts/store.ts). Nothing is
  -- written, and progress already credited at this venue is never touched.
  if exists (
    select 1
      from public.hunt_mission_placements mp
      join public.hunt_partners hp on hp.hunt_id = mp.hunt_id and hp.space_id = mp.venue_space_id
     where mp.version_id = run.version_id and mp.mission_key = p_mission_key
       and mp.placement_id = p_placement_id
       and not (hp.status = 'accepted'
                and hp.effective_at is not null and hp.effective_at <= now()
                and (hp.revoked_at is null or hp.revoked_at > now()))
  ) then
    return jsonb_build_object('result', 'venue_not_active');
  end if;

  rank_have := case p_assurance when 'none' then 0 when 'signed_node' then 1 else 3 end;
  rank_need := case m.required_assurance when 'none' then 0 when 'signed_node' then 1 else 3 end;
  if rank_have < rank_need then
    -- FH-020U: a mission placement may opt in (evidence_policy.hold_for_review = true) to keep a
    -- qualifying shortfall for staff review: a signed scan (rank 1 or more) against a staff-level
    -- mission. The opt-in and the venue come from the current mission-to-placement binding, never
    -- from the caller. Without the opt-in this refusal is exactly as before and writes nothing.
    select true, mp.venue_space_id into hold_ok, venue
      from public.hunt_mission_placements mp
      join public.hunt_placements p on p.id = mp.placement_id and p.hunt_id = mp.hunt_id
     where mp.version_id = run.version_id and mp.mission_key = p_mission_key
       and mp.placement_id = p_placement_id and p.revoked_at is null
       and rank_have >= 1 and rank_need = 3
       and mp.evidence_policy -> 'hold_for_review' = 'true'::jsonb;
    if not coalesce(hold_ok, false) then
      return jsonb_build_object('result', 'assurance_too_low');
    end if;
  end if;

  if exists (select 1 from public.hunt_progress where run_id = run.id and mission_key = p_mission_key) then
    return jsonb_build_object('result', 'already_credited');
  end if;
  -- FH-042T (owner ruling 2026-11-29): one branch per fork. The run row is locked, so of two branches
  -- claimed at once the second sees the first one's credit here and is refused.
  if m.choice_group is not null and exists (
    select 1
      from public.hunt_progress pr
      join public.hunt_missions om on om.version_id = pr.version_id and om.mission_key = pr.mission_key
     where pr.run_id = run.id and pr.disposition = 'credited'
       and om.version_id = run.version_id and om.choice_group = m.choice_group
       and om.mission_key <> p_mission_key
  ) then
    return jsonb_build_object('result', 'choice_taken');
  end if;
  if hold_ok then
    -- One held claim per run and mission: another command for the same shortfall reuses it.
    select id into held_id from public.hunt_claims
     where run_id = run.id and mission_key = p_mission_key and state = 'needs_review'
     limit 1;
    if held_id is not null then
      return jsonb_build_object('result', 'held', 'claim_id', held_id);
    end if;
  end if;
  if exists (select 1 from public.hunt_claims where run_id = run.id and mission_key = p_mission_key and evidence_id = p_evidence_id) then
    return jsonb_build_object('result', 'duplicate_evidence');
  end if;

  if hold_ok then
    insert into public.hunt_claims (hunt_id, run_id, version_id, mission_key, actor_profile_id, evidence_id,
                                    state, assurance, policy_result, idempotency_key)
    values (run.hunt_id, run.id, run.version_id, p_mission_key, p_actor, p_evidence_id,
            'needs_review', p_assurance, jsonb_build_object('placement_id', p_placement_id, 'venue_space_id', venue, 'held', 'assurance_too_low'), p_idempotency_key)
    returning id into claim_id;

    insert into public.hunt_audit (hunt_id, run_id, actor_profile_id, action, target_kind, target_id, after_state)
    values (run.hunt_id, run.id, p_actor, 'claim_held', 'claim', claim_id::text,
            jsonb_build_object('mission_key', p_mission_key, 'placement_id', p_placement_id, 'assurance', p_assurance));

    -- A held claim creates no progress, no run revision, no reward and no outbox event.
    answer := jsonb_build_object('result', 'held', 'claim_id', claim_id);
    insert into public.hunt_command_keys (actor_profile_id, action, idempotency_key, request_hash, hunt_id, response_ref)
    values (p_actor, 'claim_apply', p_idempotency_key, p_request_hash, run.hunt_id, answer);
    return answer;
  end if;

  insert into public.hunt_claims (hunt_id, run_id, version_id, mission_key, actor_profile_id, evidence_id,
                                  state, assurance, policy_result, idempotency_key)
  values (run.hunt_id, run.id, run.version_id, p_mission_key, p_actor, p_evidence_id,
          'accepted', p_assurance, jsonb_build_object('placement_id', p_placement_id), p_idempotency_key)
  returning id into claim_id;

  insert into public.hunt_progress (run_id, mission_key, hunt_id, version_id, credited_claim_id)
  values (run.id, p_mission_key, run.hunt_id, run.version_id, claim_id);

  update public.hunt_runs
     set revision = revision + 1, last_activity_at = now()
   where id = run.id;

  insert into public.hunt_audit (hunt_id, run_id, actor_profile_id, action, target_kind, target_id, after_state)
  values (run.hunt_id, run.id, p_actor, 'claim_accepted', 'claim', claim_id::text,
          jsonb_build_object('mission_key', p_mission_key, 'placement_id', p_placement_id, 'assurance', p_assurance));

  insert into public.hunt_outbox (hunt_id, consumer, event_id, event_type, aggregate_kind, aggregate_id,
                                  aggregate_revision, semantic_key, payload)
  values (run.hunt_id, 'projection', 'claim-' || claim_id::text, 'claim.accepted', 'run', run.id::text,
          run.revision + 1, 'credit:' || run.id::text || ':' || p_mission_key,
          jsonb_build_object('claim_id', claim_id, 'mission_key', p_mission_key, 'run_id', run.id));

  answer := jsonb_build_object('result', 'credited', 'claim_id', claim_id, 'run_revision', run.revision + 1);
  insert into public.hunt_command_keys (actor_profile_id, action, idempotency_key, request_hash, hunt_id, response_ref)
  values (p_actor, 'claim_apply', p_idempotency_key, p_request_hash, run.hunt_id, answer);

  return answer;
end;
$$;

revoke all on function public.hunt_claim_apply(uuid, uuid, text, uuid, text, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.hunt_claim_apply(uuid, uuid, text, uuid, text, text, text, text, integer) to service_role;

comment on function public.hunt_claim_apply(uuid, uuid, text, uuid, text, text, text, text, integer) is 'FH-010 + FH-049T + FH-020U + FH-029 + FH-044S + FH-042T + FH-050S: credit one mission through one placement in one transaction (claim, progress, audit, outbox, idempotency key). An expected progress count that no longer matches the run returns stale_progress and writes nothing. An opted-in placement keeps a qualifying assurance shortfall as one held claim (needs_review) with no progress, reward or outbox event. A venue whose partner row is not in force returns venue_not_active and writes nothing. A run on a replaced edition is credited on its own edition for 7 days after the release that replaced it, then returns version_superseded. A mission in a choice group whose run already holds a credited stop of that group returns choice_taken and writes nothing. A run that is active or completed may claim; a credit on a completed run leaves its state and completed_at alone. Service role only.';

create or replace function public.hunt_claim_review(
  p_claim_id uuid,
  p_reviewer uuid,
  p_decision text,
  p_reason text,
  p_idempotency_key text,
  p_request_hash text
)
returns jsonb
language plpgsql
set search_path to 'public', 'pg_temp'
as $$
declare
  c public.hunt_claims%rowtype;
  run public.hunt_runs%rowtype;
  stored public.hunt_command_keys%rowtype;
  answer jsonb;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if p_claim_id is null or p_reviewer is null or p_decision is null or p_idempotency_key is null or p_request_hash is null then
    raise exception 'hunt_claim_review needs a claim, reviewer, decision, key and request hash' using errcode = '22023';
  end if;
  if p_decision not in ('approve', 'reject', 'override') then
    raise exception 'unknown decision %', p_decision using errcode = '22023';
  end if;
  if p_decision = 'reject' and v_reason is null then
    raise exception 'a rejection needs a reason' using errcode = '22023';
  end if;
  if p_decision = 'override' and (v_reason is null or char_length(v_reason) < 10) then
    raise exception 'an override needs a written reason of at least 10 characters' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_reviewer::text || ':claim_review:' || p_idempotency_key, 0));

  select * into stored from public.hunt_command_keys
   where actor_profile_id = p_reviewer and action = 'claim_review' and idempotency_key = p_idempotency_key;
  if found then
    if stored.request_hash <> p_request_hash then
      return jsonb_build_object('result', 'key_conflict');
    end if;
    return coalesce(stored.response_ref, jsonb_build_object('result', 'decided')) || jsonb_build_object('replayed', true);
  end if;

  select * into c from public.hunt_claims where id = p_claim_id for update;
  if not found then
    return jsonb_build_object('result', 'claim_not_found');
  end if;

  -- The run lock keeps this credit and a player's own claim from both crediting the mission.
  select * into run from public.hunt_runs where id = c.run_id for update;

  -- Re-read the claim now that the locks are held: a concurrent reviewer may have decided it.
  select * into c from public.hunt_claims where id = p_claim_id;

  if p_decision = 'override' then
    if c.state not in ('needs_review', 'rejected') then
      return jsonb_build_object('result', 'already_decided', 'state', c.state);
    end if;
  elsif c.state <> 'needs_review' then
    return jsonb_build_object('result', 'already_decided', 'state', c.state);
  end if;

  if p_decision = 'reject' then
    update public.hunt_claims
       set state = 'rejected', reason = v_reason, reviewed_by = p_reviewer, reviewed_at = now()
     where id = c.id;
    insert into public.hunt_audit (hunt_id, run_id, actor_profile_id, action, target_kind, target_id, before_state, after_state)
    values (c.hunt_id, c.run_id, p_reviewer, 'claim_rejected', 'claim', c.id::text,
            jsonb_build_object('state', c.state), jsonb_build_object('state', 'rejected', 'reason', v_reason));
    answer := jsonb_build_object('result', 'rejected', 'claim_id', c.id);
  else
    -- FH-050S: a visit held for review on a run that has since finished is still credited.
    if run.state not in ('active', 'completed') then
      return jsonb_build_object('result', 'run_not_active');
    end if;
    if exists (select 1 from public.hunt_progress where run_id = c.run_id and mission_key = c.mission_key) then
      return jsonb_build_object('result', 'already_credited');
    end if;

    update public.hunt_claims
       set state = 'accepted', reason = coalesce(v_reason, c.reason), reviewed_by = p_reviewer, reviewed_at = now()
     where id = c.id;
    insert into public.hunt_progress (run_id, mission_key, hunt_id, version_id, credited_claim_id)
    values (c.run_id, c.mission_key, c.hunt_id, c.version_id, c.id);
    update public.hunt_runs set revision = revision + 1, last_activity_at = now() where id = run.id;

    insert into public.hunt_audit (hunt_id, run_id, actor_profile_id, action, target_kind, target_id, before_state, after_state)
    values (c.hunt_id, c.run_id, p_reviewer,
            case p_decision when 'override' then 'claim_override' else 'claim_review_approved' end,
            'claim', c.id::text,
            jsonb_build_object('state', c.state),
            jsonb_build_object('state', 'accepted', 'mission_key', c.mission_key, 'reason', v_reason));

    insert into public.hunt_outbox (hunt_id, consumer, event_id, event_type, aggregate_kind, aggregate_id,
                                    aggregate_revision, semantic_key, payload)
    values (c.hunt_id, 'projection', 'claim-' || c.id::text, 'claim.accepted', 'run', c.run_id::text,
            run.revision + 1, 'credit:' || c.run_id::text || ':' || c.mission_key,
            jsonb_build_object('claim_id', c.id, 'mission_key', c.mission_key, 'run_id', c.run_id));

    answer := jsonb_build_object('result', 'credited', 'claim_id', c.id, 'run_revision', run.revision + 1);
  end if;

  insert into public.hunt_command_keys (actor_profile_id, action, idempotency_key, request_hash, hunt_id, response_ref)
  values (p_reviewer, 'claim_review', p_idempotency_key, p_request_hash, c.hunt_id, answer);

  return answer;
end;
$$;

revoke all on function public.hunt_claim_review(uuid, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.hunt_claim_review(uuid, uuid, text, text, text, text) to service_role;

comment on function public.hunt_claim_review(uuid, uuid, text, text, text, text) is 'FH-020S + FH-050S: approve, reject or override a held claim; an approval resumes it exactly once, on a run that is active or completed. Service role only.';

commit;
