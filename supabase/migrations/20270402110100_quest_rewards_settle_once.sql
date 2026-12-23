-- PROPOSAL ONLY (Path B, Programs). Not applied anywhere. Additive and safe to run twice.
--
-- WHAT IS WRONG TODAY
-- Three Quest rewards are written as two or more separate requests from the app, with nothing
-- holding them together. Each has a state it cannot get out of:
--
--   1. The Expression Challenge purse. lib/quest/expression.ts marks the challenge done, then
--      claims a reward_grants row, then writes the ledger. When the ledger write fails the claim is
--      released, but the mark stays. Every later submit reads "already done" and pays nothing, so
--      the member keeps a finished challenge and never gets its 50 Zaps or 30 Gems.
--   2. The Journey finish purse. lib/quest/complete.ts claims `journey.finish.zaps:…` and then
--      awards. A request that stops between the two leaves a claim with no Zaps behind it, and
--      every retry reads the claim as "paid".
--   3. The Trophy badge. lib/awards/cosmetics.ts reads store_redemptions and then inserts.
--      store_redemptions has no unique key, so two grants at the same moment both insert. Because
--      of that the retry branch of a completion never re-grants the badge, and a completion that
--      stopped before the badge never gets one.
--
-- THE FIX
-- One function per reward. Each takes a transaction lock for that member and that reward, decides
-- from the rows themselves whether the reward is owed, and writes the claim and the ledger row (or
-- the badge) in the SAME transaction. A failure at any point rolls the whole reward back, so a
-- retry starts clean: never two, never zero.
--
-- The app calls these when they exist and keeps its old path when they do not (lib/quest/settle.ts),
-- so this file can be applied before or after the code ships.
--
-- NOT REPAIRED: a claim row left behind by the old code with no ledger row (a request that died
-- between its claim and its award) still reads as paid here. The ledger rows carry no key that
-- ties them to one claim for the Journey purse, so telling "paid" from "claimed only" would be a
-- guess. From this file on that state cannot be created.
--
-- Rollback: drop function public.settle_expression_purse(uuid, uuid, uuid, integer, text, uuid, integer, integer);
--           drop function public.settle_journey_finish_purse(uuid, uuid, integer, integer, integer, integer);
--           drop function public.grant_store_item_once(uuid, text);

-- 1. The Expression Challenge: the mark and its one purse, together.
create or replace function public.settle_expression_purse(
  _profile   uuid,
  _challenge uuid,
  _journey   uuid,
  _season    integer,
  _mode      text,
  _circle    uuid,
  _zaps      integer,
  _gems      integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_circle_key text := 'expression.circle:' || _profile::text || ':' || _journey::text || ':' || _season::text;
  v_online_key text := 'expression.online:' || _profile::text || ':' || _journey::text || ':' || _season::text;
  v_marked     boolean;
  v_paid       boolean;
begin
  if _mode is null or _mode not in ('circle', 'online') then
    raise exception 'settle_expression_purse: mode must be circle or online';
  end if;

  -- One member, one challenge, one at a time. A Circle submit and an online submit take turns.
  perform pg_advisory_xact_lock(hashtextextended('expression:' || _profile::text || ':' || _challenge::text, 0));

  insert into public.challenge_progress (profile_id, challenge_id, completed_at)
  values (_profile, _challenge, now())
  on conflict (profile_id, challenge_id) do update set completed_at = now()
    where public.challenge_progress.completed_at is null;
  v_marked := found;

  -- Owed only when NEITHER purse was ever claimed or paid for this member, Journey and season.
  -- The ledger is read as well as the claim, so a purse paid before claims existed is not paid again.
  select
    exists (select 1 from public.reward_grants g
             where g.profile_id = _profile and g.rule_key in (v_circle_key, v_online_key))
    or exists (select 1 from public.zap_transactions z
                where z.profile_id = _profile and z.action_type = 'expression_challenge'
                  and z.metadata ->> 'journeyId' = _journey::text and z.metadata ->> 'season' = _season::text)
    or exists (select 1 from public.gem_transactions t
                where t.profile_id = _profile and t.action_type = 'expression_challenge'
                  and t.metadata ->> 'journeyId' = _journey::text and t.metadata ->> 'season' = _season::text)
    into v_paid;

  if v_paid then
    return jsonb_build_object('marked', v_marked, 'zaps', 0, 'gems', 0);
  end if;

  if _mode = 'circle' then
    if coalesce(_zaps, 0) <= 0 then
      return jsonb_build_object('marked', v_marked, 'zaps', 0, 'gems', 0);
    end if;
    insert into public.reward_grants (rule_key, profile_id, reward_kind, amount, detail)
    values (v_circle_key, _profile, 'zaps', _zaps, 'Expression Challenge');
    insert into public.zap_transactions (profile_id, action_type, amount, metadata)
    values (_profile, 'expression_challenge', _zaps,
            jsonb_build_object('journeyId', _journey, 'season', _season, 'circleId', _circle));
    return jsonb_build_object('marked', v_marked, 'zaps', _zaps, 'gems', 0);
  end if;

  if coalesce(_gems, 0) <= 0 then
    return jsonb_build_object('marked', v_marked, 'zaps', 0, 'gems', 0);
  end if;
  insert into public.reward_grants (rule_key, profile_id, reward_kind, amount, detail)
  values (v_online_key, _profile, 'gems', _gems, 'Expression Challenge');
  insert into public.gem_transactions (profile_id, action_type, amount, metadata)
  values (_profile, 'expression_challenge', _gems,
          jsonb_build_object('rule', v_online_key, 'label', 'Expression Challenge', 'journeyId', _journey, 'season', _season));
  return jsonb_build_object('marked', v_marked, 'zaps', 0, 'gems', _gems);
end;
$$;

comment on function public.settle_expression_purse(uuid, uuid, uuid, integer, text, uuid, integer, integer) is
  'Marks an Expression Challenge done and pays its one purse (Zaps at a Circle, Gems online) in one transaction under a per-member lock. Pays only when neither purse was ever claimed or paid for that member, Journey and season. Service role only.';

revoke all on function public.settle_expression_purse(uuid, uuid, uuid, integer, text, uuid, integer, integer)
  from public, anon, authenticated;
grant execute on function public.settle_expression_purse(uuid, uuid, uuid, integer, text, uuid, integer, integer)
  to service_role;

-- 2. The Journey finish purse: the claim and the Zaps, together.
-- _amount and _daily_cap are the live zap_config values the app read; _nominal is the purse the
-- claim row records for the Vault log, as lib/quest/complete.ts already does.
create or replace function public.settle_journey_finish_purse(
  _profile   uuid,
  _journey   uuid,
  _season    integer,
  _amount    integer,
  _daily_cap integer,
  _nominal   integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key   text := 'journey.finish.zaps:' || _profile::text || ':' || _journey::text || ':' || _season::text;
  v_award jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended(v_key, 0));

  -- Only a recorded completion has a purse.
  if not exists (select 1 from public.journey_completions c
                  where c.profile_id = _profile and c.journey_id = _journey and c.season = _season) then
    return jsonb_build_object('paid', false, 'reason', 'no_completion');
  end if;
  if exists (select 1 from public.reward_grants g where g.profile_id = _profile and g.rule_key = v_key) then
    return jsonb_build_object('paid', false, 'reason', 'already_paid');
  end if;
  if coalesce(_amount, 0) <= 0 then
    return jsonb_build_object('paid', false, 'reason', 'nothing_to_pay');
  end if;

  v_award := public.award_zaps_atomic(_profile, 'journey_finished', _amount, _daily_cap, '{}'::jsonb);
  if not coalesce((v_award ->> 'awarded')::boolean, false) then
    -- Nothing was written, so nothing is claimed: a later call can pay.
    return jsonb_build_object('paid', false, 'reason', 'not_awarded');
  end if;

  insert into public.reward_grants (rule_key, profile_id, reward_kind, amount, detail)
  values (v_key, _profile, 'zaps', coalesce(_nominal, _amount), 'Journey finished');
  return jsonb_build_object('paid', true, 'amount', _amount);
end;
$$;

comment on function public.settle_journey_finish_purse(uuid, uuid, integer, integer, integer, integer) is
  'Pays the Journey finish Zap purse once for a recorded completion: the reward_grants claim and the zap_transactions row are written in one transaction under a per-purse lock. Service role only.';

revoke all on function public.settle_journey_finish_purse(uuid, uuid, integer, integer, integer, integer)
  from public, anon, authenticated;
grant execute on function public.settle_journey_finish_purse(uuid, uuid, integer, integer, integer, integer)
  to service_role;

-- 3. A granted cosmetic (the Trophy badge, the Full Spectrum banner): held once, whoever asks.
create or replace function public.grant_store_item_once(
  _profile uuid,
  _slug    text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item uuid;
begin
  select i.id into v_item from public.store_items i where i.slug = _slug;
  if v_item is null then
    return jsonb_build_object('granted', false, 'reason', 'no_item');
  end if;

  perform pg_advisory_xact_lock(hashtextextended('store.grant:' || _profile::text || ':' || v_item::text, 0));

  if exists (select 1 from public.store_redemptions r where r.profile_id = _profile and r.item_id = v_item) then
    return jsonb_build_object('granted', false, 'reason', 'already_held');
  end if;
  insert into public.store_redemptions (profile_id, item_id, gems_spent, metadata)
  values (_profile, v_item, 0, jsonb_build_object('granted', true, 'slug', _slug));
  return jsonb_build_object('granted', true);
end;
$$;

comment on function public.grant_store_item_once(uuid, text) is
  'Grants a store item to a member at no cost unless they already hold it. The check and the insert run under one per-member, per-item lock, so two grants at the same moment add one row. granted is true only for the call that added it. Service role only.';

revoke all on function public.grant_store_item_once(uuid, text) from public, anon, authenticated;
grant execute on function public.grant_store_item_once(uuid, text) to service_role;
