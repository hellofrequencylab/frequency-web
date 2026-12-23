-- Hunts: a venue Space that is not active closes its stops, in the claim command and in the finish.
-- (Owner decision, 21 December 2026: a suspended, archived or otherwise inactive Space's stops close
-- automatically, the same way a withdrawn partner's do. The Trail stays finishable on the stops that
-- are left, and a visit confirmed before the suspension is kept.)
--
-- Before: hunt_claim_apply read the partner row and never the Space. A member who scanned the printed
-- code of a suspended Space was still credited. hunt_run_finish (20270402120000) compared the closed
-- placements by the same partner-only rule.
--
-- After:
--   1. hunt_claim_apply answers venue_not_active (why: space_inactive) and writes nothing when the
--      placement's venue Space has a status other than 'active'. It reads the Space row FOR SHARE, so
--      a suspension and a claim in flight take turns. Everything else is as in 20270346650000.
--   2. hunt_run_finish counts such a placement as closed, locks the edition's venue Spaces FOR SHARE,
--      and marks its stale_closures answer with counts_spaces so the app can tell this definition
--      from the one in 20270402120000. Everything else is as in 20270402120000.
-- hunt_team_claim_apply calls hunt_claim_apply and needs no change. A Space made active again takes
-- visits again at once: nothing is stored. A placement with no venue Space is unchanged.
--
-- App fallback while this file is not installed: lib/hunts/claim-store.ts and lib/hunts/team-store.ts
-- refuse a visit at an inactive Space before they call the command (no lock, so a suspension that
-- lands inside one request can still credit that one visit), and lib/hunts/run-finish.ts repeats a
-- finish with the partner-only placements when stale_closures comes back without counts_spaces.
--
-- Additive and idempotent (create or replace, same signatures and grants). Service role only.
--
-- Rollback: re-run the hunt_claim_apply definition from 20270346650000_hunt_finished_keeps_collecting.sql
-- and the hunt_run_finish definition from 20270402120000_hunt_run_finish.sql.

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
  venue_space uuid;
  venue_status text;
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

  -- Owner decision, 21 December 2026: a venue Space that is not active (suspended, archived, or any
  -- other status) takes no visit, the same as a partner that withdrew. The Space row is read with a
  -- share lock, so a suspension and a claim take turns: a claim already past this line finishes before
  -- the suspension lands, and a claim that arrives during the suspension waits and then reads it. A
  -- placement with no venue Space is unchanged. Nothing is written, and a visit credited before the
  -- suspension is never touched (the stored answer above still replays it).
  select mp.venue_space_id into venue_space
    from public.hunt_mission_placements mp
   where mp.version_id = run.version_id and mp.mission_key = p_mission_key and mp.placement_id = p_placement_id;
  if venue_space is not null then
    select s.status::text into venue_status from public.spaces s where s.id = venue_space for share;
    if found and venue_status is distinct from 'active' then
      return jsonb_build_object('result', 'venue_not_active', 'why', 'space_inactive');
    end if;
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

comment on function public.hunt_claim_apply(uuid, uuid, text, uuid, text, text, text, text, integer) is 'FH-010 + FH-049T + FH-020U + FH-029 + FH-044S + FH-042T + FH-050S: credit one mission through one placement in one transaction (claim, progress, audit, outbox, idempotency key). An expected progress count that no longer matches the run returns stale_progress and writes nothing. An opted-in placement keeps a qualifying assurance shortfall as one held claim (needs_review) with no progress, reward or outbox event. A venue whose partner row is not in force returns venue_not_active and writes nothing. So does a venue Space whose status is not active (why: space_inactive). A run on a replaced edition is credited on its own edition for 7 days after the release that replaced it, then returns version_superseded. A mission in a choice group whose run already holds a credited stop of that group returns choice_taken and writes nothing. A run that is active or completed may claim; a credit on a completed run leaves its state and completed_at alone. Service role only.';

create or replace function public.hunt_run_finish(
  p_run_id uuid,
  p_expected_credited_count integer,
  p_closed_placements uuid[]
)
returns jsonb
language plpgsql
set search_path to 'public', 'pg_temp'
as $$
declare
  run public.hunt_runs%rowtype;
  h public.hunts%rowtype;
  credited_total integer;
  closed_now uuid[];
  closed_said uuid[];
  finished_at timestamptz := now();
begin
  if p_run_id is null or p_expected_credited_count is null then
    raise exception 'hunt_run_finish needs a run and the credited count its caller read' using errcode = '22023';
  end if;

  -- The claim command's lock: a credit and a finish on one run take turns.
  select * into run from public.hunt_runs where id = p_run_id for update;
  if not found then
    return jsonb_build_object('result', 'run_not_found');
  end if;
  if run.state = 'completed' then
    return jsonb_build_object('result', 'already', 'completed_at', run.completed_at);
  end if;
  if run.state <> 'active' then
    return jsonb_build_object('result', 'run_not_active');
  end if;

  select * into h from public.hunts where id = run.hunt_id;
  if h.status <> 'live' then
    return jsonb_build_object('result', 'hunt_not_live');
  end if;

  -- A venue cannot withdraw, be ended or be accepted back between here and the write below.
  perform 1 from public.hunt_partners where hunt_id = run.hunt_id order by space_id for share;
  -- Nor can a venue Space of this edition be suspended, archived or reinstated.
  perform 1 from public.spaces s
    where s.id in (select mp.venue_space_id from public.hunt_mission_placements mp
                    where mp.version_id = run.version_id and mp.venue_space_id is not null)
    order by s.id for share;

  select count(*)::integer into credited_total
    from public.hunt_progress where run_id = run.id and disposition = 'credited';
  if credited_total <> p_expected_credited_count then
    return jsonb_build_object('result', 'stale_progress');
  end if;

  select coalesce(array_agg(distinct mp.placement_id order by mp.placement_id), '{}'::uuid[]) into closed_now
    from public.hunt_mission_placements mp
    join public.hunt_placements p on p.id = mp.placement_id and p.hunt_id = mp.hunt_id
   where mp.version_id = run.version_id
     and (p.revoked_at is not null
          or exists (
            select 1 from public.hunt_partners hp
             where hp.hunt_id = mp.hunt_id and hp.space_id = mp.venue_space_id
               and not (hp.status = 'accepted'
                        and hp.effective_at is not null and hp.effective_at <= now()
                        and (hp.revoked_at is null or hp.revoked_at > now())))
          or exists (
            select 1 from public.spaces s
             where s.id = mp.venue_space_id and s.status::text is distinct from 'active'));
  -- Null: the caller's decision counted no stop out, so no closure can make it stale.
  if p_closed_placements is not null then
    select coalesce(array_agg(distinct x order by x), '{}'::uuid[]) into closed_said from unnest(p_closed_placements) as x;
    if closed_now <> closed_said then
      return jsonb_build_object('result', 'stale_closures', 'counts_spaces', true);
    end if;
  end if;

  update public.hunt_runs
     set state = 'completed', completed_at = finished_at, last_activity_at = finished_at
   where id = run.id and state = 'active';

  insert into public.hunt_audit (hunt_id, run_id, action, target_kind, target_id, after_state)
  values (run.hunt_id, run.id, 'run_completed', 'run', run.id::text,
          jsonb_build_object('state', 'completed', 'completed_at', finished_at, 'version_id', run.version_id,
                             'credited_stops', credited_total, 'closed_placements', cardinality(closed_now)));

  return jsonb_build_object('result', 'finished', 'completed_at', finished_at);
end;
$$;

revoke all on function public.hunt_run_finish(uuid, integer, uuid[]) from public, anon, authenticated;
grant execute on function public.hunt_run_finish(uuid, integer, uuid[]) to service_role;

comment on function public.hunt_run_finish(uuid, integer, uuid[]) is 'Hunts: move one run from active to completed exactly once, with its audit row, under the run lock and with the Hunt''s partner rows locked. The caller passes the credited count and the closed placements its finish decision rested on; a difference answers stale_progress or stale_closures and writes nothing. A placement is closed when its code was pulled, its venue''s partner row is not in force, or its venue Space is not active. Null placements means the decision counted no stop out, and only the count is compared. Service role only.';

commit;
