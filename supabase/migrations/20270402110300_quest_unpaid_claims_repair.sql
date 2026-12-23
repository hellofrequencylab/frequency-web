-- PROPOSAL ONLY (Path B, Programs, round 5). Not applied anywhere. Additive and safe to run twice.
-- Needs 20270402110100_quest_rewards_settle_once.sql's tables only (reward_grants,
-- journey_completions, zap_transactions, gem_transactions) and award_zaps_atomic.
--
-- WHAT IS WRONG TODAY
-- The old write order claimed a reward and then paid it in a second request. A request that died
-- between the two left a claim with nothing behind it. 20270402110100 stopped that state being
-- created, and said plainly that it did not repair the ones already there: its functions read any
-- claim as "paid", so those members are never paid, by a retry or by the recovery pass.
--
-- THE DECISION, BY THE SETTLE-ONCE MODEL: decide from the rows, under a lock, in one transaction.
--
--   Journey finish purse. Its ledger rows carry no Journey, so no single claim can be tied to a
--   single payment. The member's totals can: every claim that was paid has a `journey_finished`
--   ledger row written at or after it. So for one member
--       owed = (finish claims older than the wait) - (finish ledger rows since their first claim)
--   and that many purses are paid, never more. Extra ledger rows (a purse paid before claims
--   existed, a payment for a claim still inside the wait) only make `owed` smaller, so the rule
--   can leave a member unpaid for a while and can never pay one twice. Each payment adds a ledger
--   row, so the next pass counts it and pays nothing.
--
--   Expression purse. Its ledger rows do carry the Journey and the season, so each claim is
--   checked on its own: paid when a ledger row for that Journey and season exists in either
--   ledger. A ledger row with no Journey on it (written by older code) cannot be matched, so each
--   one cancels one unmatched claim of the same kind instead of being ignored.
--
--   The wait is ten minutes, the same window lib/qr/referral.ts uses for a stale claim: a claim
--   younger than that may belong to a request that is still on its way to paying.
--
-- Rollback: drop function public.repair_unpaid_quest_claims(uuid, integer, integer);
--           drop function public.quest_reward_recovery_candidates(integer, integer);
-- The app reads both as "not installed" when absent and behaves as it did before (lib/quest/settle.ts).

create or replace function public.repair_unpaid_quest_claims(
  _profile          uuid,
  _finish_amount    integer,
  _finish_daily_cap integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_wait      constant interval := interval '10 minutes';
  v_max       constant integer  := 10;   -- purses one call pays; the rest wait for the next pass
  v_aged      integer;
  v_ledger    integer;
  v_owed      integer;
  v_award     jsonb;
  v_finish    integer := 0;
  v_zaps      integer := 0;
  v_gems      integer := 0;
  v_loose_zap integer;
  v_loose_gem integer;
  r           record;
begin
  -- One repair per member at a time. Two passes take turns, and the second counts what the first paid.
  perform pg_advisory_xact_lock(hashtextextended('quest.repair:' || _profile::text, 0));

  -- 1. The Journey finish purse. Both counts come from ONE statement, so they are one snapshot:
  --    a purse another session settles meanwhile shows as claim and ledger row together, or not at all.
  select c.aged,
         (select count(*) from public.zap_transactions z
           where z.profile_id = _profile and z.action_type = 'journey_finished'
             and z.created_at >= c.first_at - interval '1 minute')
    into v_aged, v_ledger
    from (select count(*) filter (where g.granted_at <= now() - v_wait) as aged,
                 min(g.granted_at) as first_at
            from public.reward_grants g
           where g.profile_id = _profile
             and starts_with(g.rule_key, 'journey.finish.zaps:' || _profile::text || ':')) c;

  v_owed := least(coalesce(v_aged, 0) - coalesce(v_ledger, 0), v_max);
  if v_owed > 0 and coalesce(_finish_amount, 0) > 0 then
    for i in 1 .. v_owed loop
      v_award := public.award_zaps_atomic(_profile, 'journey_finished', _finish_amount, _finish_daily_cap,
                                          jsonb_build_object('repair', 'unpaid_claim'));
      exit when not coalesce((v_award ->> 'awarded')::boolean, false);   -- the daily cap: a later pass pays
      v_finish := v_finish + 1;
    end loop;
  end if;

  -- 2. The Expression purse: each aged claim against the ledger rows for its own Journey and season.
  select count(*) into v_loose_zap from public.zap_transactions z
   where z.profile_id = _profile and z.action_type = 'expression_challenge' and z.metadata ->> 'journeyId' is null;
  select count(*) into v_loose_gem from public.gem_transactions t
   where t.profile_id = _profile and t.action_type = 'expression_challenge' and t.metadata ->> 'journeyId' is null;

  for r in
    select g.rule_key, g.amount,
           starts_with(g.rule_key, 'expression.circle:') as circle,
           split_part(g.rule_key, ':', 3) as journey,
           split_part(g.rule_key, ':', 4) as season
      from public.reward_grants g
     where g.profile_id = _profile
       and g.granted_at <= now() - v_wait
       and g.amount > 0
       and split_part(g.rule_key, ':', 4) ~ '^[0-9]+$'
       and (starts_with(g.rule_key, 'expression.circle:' || _profile::text || ':')
         or starts_with(g.rule_key, 'expression.online:' || _profile::text || ':'))
     order by g.rule_key
     limit v_max
  loop
    continue when exists (select 1 from public.zap_transactions z
                           where z.profile_id = _profile and z.action_type = 'expression_challenge'
                             and z.metadata ->> 'journeyId' = r.journey and z.metadata ->> 'season' = r.season)
               or exists (select 1 from public.gem_transactions t
                           where t.profile_id = _profile and t.action_type = 'expression_challenge'
                             and t.metadata ->> 'journeyId' = r.journey and t.metadata ->> 'season' = r.season);
    if r.circle then
      if v_loose_zap > 0 then v_loose_zap := v_loose_zap - 1; continue; end if;
      insert into public.zap_transactions (profile_id, action_type, amount, metadata)
      values (_profile, 'expression_challenge', r.amount,
              jsonb_build_object('journeyId', r.journey, 'season', r.season::integer, 'repair', 'unpaid_claim'));
      v_zaps := v_zaps + 1;
    else
      if v_loose_gem > 0 then v_loose_gem := v_loose_gem - 1; continue; end if;
      insert into public.gem_transactions (profile_id, action_type, amount, metadata)
      values (_profile, 'expression_challenge', r.amount,
              jsonb_build_object('rule', r.rule_key, 'label', 'Expression Challenge',
                                 'journeyId', r.journey, 'season', r.season::integer, 'repair', 'unpaid_claim'));
      v_gems := v_gems + 1;
    end if;
  end loop;

  return jsonb_build_object('finish', v_finish, 'expression_zaps', v_zaps, 'expression_gems', v_gems);
end;
$$;

comment on function public.repair_unpaid_quest_claims(uuid, integer, integer) is
  'Pays the Quest rewards one member claimed and was never paid (a claim row older than ten minutes with no ledger row behind it). Journey finish purse: aged claims minus finish ledger rows, counted in one snapshot under a per-member lock. Expression purse: each aged claim with no ledger row for its Journey and season. Repeating it pays nothing more. Service role only.';

revoke all on function public.repair_unpaid_quest_claims(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.repair_unpaid_quest_claims(uuid, integer, integer) to service_role;

-- Who the recovery pass should look at: members with a recorded completion this season and no
-- purse claim, or with a claim the rules above would pay. At most _limit members (1 to 200), in
-- no fixed order, so a member the pass cannot help never keeps the others out of every run.
create or replace function public.quest_reward_recovery_candidates(
  _season integer,
  _limit  integer
)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  with unclaimed as (
    select c.profile_id
      from public.journey_completions c
     where c.season = _season
       and c.completed_at <= now() - interval '10 minutes'
       and not exists (select 1 from public.reward_grants g
                        where g.profile_id = c.profile_id
                          and g.rule_key = 'journey.finish.zaps:' || c.profile_id::text || ':' || c.journey_id::text || ':' || c.season::text)
  ),
  finish_claims as (
    select g.profile_id,
           count(*) filter (where g.granted_at <= now() - interval '10 minutes') as aged,
           min(g.granted_at) as first_at
      from public.reward_grants g
     where starts_with(g.rule_key, 'journey.finish.zaps:')
     group by g.profile_id
  ),
  unpaid_finish as (
    select f.profile_id
      from finish_claims f
     where f.aged > (select count(*) from public.zap_transactions z
                      where z.profile_id = f.profile_id and z.action_type = 'journey_finished'
                        and z.created_at >= f.first_at - interval '1 minute')
  ),
  unpaid_expression as (
    select g.profile_id
      from public.reward_grants g
     where (starts_with(g.rule_key, 'expression.circle:') or starts_with(g.rule_key, 'expression.online:'))
       and g.granted_at <= now() - interval '10 minutes'
       and g.amount > 0
       and split_part(g.rule_key, ':', 4) ~ '^[0-9]+$'
       and not exists (select 1 from public.zap_transactions z
                        where z.profile_id = g.profile_id and z.action_type = 'expression_challenge'
                          and z.metadata ->> 'journeyId' = split_part(g.rule_key, ':', 3)
                          and z.metadata ->> 'season' = split_part(g.rule_key, ':', 4))
       and not exists (select 1 from public.gem_transactions t
                        where t.profile_id = g.profile_id and t.action_type = 'expression_challenge'
                          and t.metadata ->> 'journeyId' = split_part(g.rule_key, ':', 3)
                          and t.metadata ->> 'season' = split_part(g.rule_key, ':', 4))
  )
  select s.profile_id
    from (select profile_id from unclaimed
          union select profile_id from unpaid_finish
          union select profile_id from unpaid_expression) s
   order by random()
   limit greatest(1, least(coalesce(_limit, 25), 200));
$$;

comment on function public.quest_reward_recovery_candidates(integer, integer) is
  'Members the Quest reward recovery pass should settle: a recorded completion of the season with no finish purse claim, or a claim older than ten minutes with no ledger row behind it. At most _limit (1 to 200), in no fixed order. Read only. Service role only.';

revoke all on function public.quest_reward_recovery_candidates(integer, integer) from public, anon, authenticated;
grant execute on function public.quest_reward_recovery_candidates(integer, integer) to service_role;
