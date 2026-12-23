-- Hunts: mark a run finished in one transaction, on facts checked under the run lock.
-- (Owner decision, 21 December 2026: when a partner venue withdraws, the Trail stays finishable on the
-- stops that are still open.)
--
-- Before: lib/hunts/run-finish.ts read the run's credits, asked the graph engine whether the finish
-- rule was met, and wrote `completed` with a plain conditional update. That was sound while the answer
-- depended on the credits alone. It now also depends on which stops are closed right now (a venue that
-- withdrew is counted out), and that can change between the read and the write: a venue withdraws, or
-- is accepted back, or a credit lands, while two devices are finishing the same run.
--
-- After: hunt_run_finish(run, credited count, closed placements) takes the same row lock the claim
-- command takes (hunt_runs FOR UPDATE), locks the Hunt's partner rows against a concurrent change, and
-- compares both facts the caller's decision rested on with what is true now:
--   * the number of credited stops on the run, and
--   * the set of this edition's placements that are closed: a pulled code, or a venue whose partner
--     row is not in force (the rule hunt_claim_apply uses, migration 20270346081000).
-- A difference answers stale_progress or stale_closures and writes nothing; the caller rereads and
-- decides again. A caller whose decision counted no stop out (the published rule was met by the credits
-- alone) passes null for the placements, and only the credited count is compared. Otherwise the run moves from active to completed exactly once, with its audit row in
-- the same transaction. A second caller reads `already`. The graph rule itself stays in the app
-- (lib/hunts/graph): this command decides nothing about the route, it only refuses a stale decision.
--
-- Rewards are untouched: hunt_reward_grant still grants one reward to one finished run, once.
--
-- Additive and idempotent. Service role only. Nothing calls it until lib/hunts/run-finish.ts ships;
-- that file falls back to the conditional update while this function is absent.
--
-- Rollback: drop function if exists public.hunt_run_finish(uuid, integer, uuid[]);

begin;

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
                        and (hp.revoked_at is null or hp.revoked_at > now()))));
  -- Null: the caller's decision counted no stop out, so no closure can make it stale.
  if p_closed_placements is not null then
    select coalesce(array_agg(distinct x order by x), '{}'::uuid[]) into closed_said from unnest(p_closed_placements) as x;
    if closed_now <> closed_said then
      return jsonb_build_object('result', 'stale_closures');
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

comment on function public.hunt_run_finish(uuid, integer, uuid[]) is 'Hunts: move one run from active to completed exactly once, with its audit row, under the run lock and with the Hunt''s partner rows locked. The caller passes the credited count and the closed placements its finish decision rested on; a difference answers stale_progress or stale_closures and writes nothing. Null placements means the decision counted no stop out, and only the count is compared. Service role only.';

commit;
