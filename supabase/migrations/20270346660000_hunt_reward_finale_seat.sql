-- FH-031U: the reward grant itself checks the finale seat.
--
-- Before: on a Hunt that ends at an Event, only the app refused a completion reward to a player the
-- host Event does not admit (lib/hunts/finale-store.ts grantRunReward, lib/hunts/rally-finale.ts
-- grantFinaleReward). hunt_reward_grant granted it to any finished run, so the rule rested on one
-- caller. After: when the run's edition names a finale Event (hunt_versions.policy.finale.event_id) and
-- the reward is a completion reward (its eligibility names no stops), the command answers not_admitted
-- and writes nothing unless the caller holds a succeeded, unrefunded ticket or a going RSVP that is not
-- pending at that Event, and the Event is published, not removed and not cancelled.
--
-- Only that check is added, after the eligibility check and before already_granted and the stock
-- check, so a refused player never takes a unit. Every other answer, the five-argument signature and
-- the service_role-only grant are exactly as in 20270346042000. The app keeps its own, richer check
-- (it also names why: full, waitlisted, refunded) and words the answer; this is the floor under it.
-- Dark: no path calls this function until HUNTS_REWARDS_ENABLED is on.
--
-- Idempotent (create or replace). ROLLBACK: re-run the hunt_reward_grant definition from
-- 20270346042000_hunt_rewards.sql.

begin;

create or replace function public.hunt_reward_grant(
  p_actor uuid,
  p_run_id uuid,
  p_reward_key text,
  p_idempotency_key text,
  p_request_hash text
)
returns jsonb
language plpgsql
set search_path to 'public', 'pg_temp'
as $$
declare
  run public.hunt_runs%rowtype;
  h public.hunts%rowtype;
  r public.hunt_rewards%rowtype;
  stored public.hunt_command_keys%rowtype;
  grant_id uuid;
  needed jsonb;
  held integer;
  answer jsonb;
  completion boolean := false;
  finale_event uuid;
begin
  if p_actor is null or p_run_id is null or p_reward_key is null or p_idempotency_key is null or p_request_hash is null then
    raise exception 'hunt_reward_grant needs an actor, run, reward, key and request hash' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_actor::text || ':reward_grant:' || p_idempotency_key, 0));

  select * into stored from public.hunt_command_keys
   where actor_profile_id = p_actor and action = 'reward_grant' and idempotency_key = p_idempotency_key;
  if found then
    if stored.request_hash <> p_request_hash then
      return jsonb_build_object('result', 'key_conflict');
    end if;
    return coalesce(stored.response_ref, jsonb_build_object('result', 'granted')) || jsonb_build_object('replayed', true);
  end if;

  select * into run from public.hunt_runs where id = p_run_id and subject_profile_id = p_actor;
  if not found then
    return jsonb_build_object('result', 'run_not_found');
  end if;
  select * into h from public.hunts where id = run.hunt_id;
  if h.status not in ('live', 'ended') then
    return jsonb_build_object('result', 'hunt_not_live');
  end if;

  -- The reward row lock is the stock serialiser: every claimant of this reward queues here.
  select * into r from public.hunt_rewards
   where hunt_id = run.hunt_id and version_id = run.version_id and reward_key = p_reward_key
   for update;
  if not found or r.retired_at is not null then
    return jsonb_build_object('result', 'reward_not_found');
  end if;

  -- Eligibility reads the run as it is now, after the lock.
  select * into run from public.hunt_runs where id = p_run_id;
  needed := r.eligibility -> 'missions';
  if needed is not null and jsonb_typeof(needed) = 'array' then
    if exists (
      select 1 from jsonb_array_elements_text(needed) m(key)
       where not exists (select 1 from public.hunt_progress p
                          where p.run_id = run.id and p.mission_key = m.key and p.disposition = 'credited')
    ) then
      return jsonb_build_object('result', 'not_eligible');
    end if;
  else
    completion := true;
    if run.state <> 'completed' then
      return jsonb_build_object('result', 'not_eligible');
    end if;
  end if;

  -- FH-031U: a Hunt that ends at an Event. The Event owns admission, so a completion reward is granted
  -- only to a caller the host Event admits right now: a succeeded ticket that was not refunded, or a
  -- going RSVP the host is not still deciding. A waitlist place, a pending request, a refunded ticket,
  -- a seat at any other Event, and a missing, cancelled, removed or unpublished Event are all
  -- not_admitted. Nothing is written. A reward earned by named stops is not a completion reward and
  -- is untouched, and so is a Hunt whose edition names no finale.
  if completion then
    select case when v.policy -> 'finale' ->> 'event_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                then (v.policy -> 'finale' ->> 'event_id')::uuid end
      into finale_event
      from public.hunt_versions v where v.id = run.version_id;
    if finale_event is not null then
      if not exists (
        select 1 from public.events e
         where e.id = finale_event and e.status = 'published' and e.removed_at is null
           and coalesce(e.is_cancelled, false) = false
      ) or not (
        exists (
          select 1 from public.event_tickets t
           where t.event_id = finale_event and t.buyer_profile_id = p_actor
             and t.status = 'succeeded' and t.refunded_at is null
        ) or exists (
          select 1 from public.event_rsvps s
           where s.event_id = finale_event and s.profile_id = p_actor
             and s.status = 'going' and s.approval_status <> 'pending'
        )
      ) then
        return jsonb_build_object('result', 'not_admitted');
      end if;
    end if;
  end if;

  if exists (select 1 from public.hunt_reward_grants where reward_id = r.id and run_id = run.id) then
    return jsonb_build_object('result', 'already_granted');
  end if;
  select count(*) into held from public.hunt_reward_grants
   where reward_id = r.id and profile_id = p_actor and state <> 'revoked';
  if held >= r.per_player_limit then
    return jsonb_build_object('result', 'already_granted');
  end if;

  if r.stock is not null and r.granted_count >= r.stock then
    return jsonb_build_object('result', 'sold_out', 'terms', r.stock_terms);
  end if;

  insert into public.hunt_reward_grants (hunt_id, reward_id, run_id, profile_id, grant_key)
  values (run.hunt_id, r.id, run.id, p_actor, 'grant-' || r.id::text || '-' || run.id::text)
  returning id into grant_id;
  update public.hunt_rewards set granted_count = granted_count + 1 where id = r.id;

  insert into public.hunt_audit (hunt_id, run_id, actor_profile_id, action, target_kind, target_id, after_state)
  values (run.hunt_id, run.id, p_actor, 'reward_granted', 'reward_grant', grant_id::text,
          jsonb_build_object('reward_key', r.reward_key, 'remaining', case when r.stock is null then null else r.stock - r.granted_count - 1 end));

  insert into public.hunt_outbox (hunt_id, consumer, event_id, event_type, aggregate_kind, aggregate_id,
                                  aggregate_revision, semantic_key, payload)
  values (run.hunt_id, 'reward', 'grant-' || grant_id::text, 'reward.granted', 'run', run.id::text,
          run.revision, 'reward:' || r.id::text || ':' || run.id::text,
          jsonb_build_object('grant_id', grant_id, 'reward_key', r.reward_key, 'kind', r.kind, 'run_id', run.id));

  answer := jsonb_build_object('result', 'granted', 'grant_id', grant_id, 'reward_key', r.reward_key);
  insert into public.hunt_command_keys (actor_profile_id, action, idempotency_key, request_hash, hunt_id, response_ref)
  values (p_actor, 'reward_grant', p_idempotency_key, p_request_hash, run.hunt_id, answer);

  return answer;
end;
$$;

revoke all on function public.hunt_reward_grant(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.hunt_reward_grant(uuid, uuid, text, text, text) to service_role;

comment on function public.hunt_reward_grant(uuid, uuid, text, text, text) is 'FH-021 + FH-031U: grant one reward to a finished run; serialised on the reward row so the last unit goes to one claimant. On a Hunt whose edition names a finale Event, a completion reward answers not_admitted and writes nothing unless the caller holds a succeeded, unrefunded ticket or a going, not pending RSVP at that published Event. Service role only.';

commit;
