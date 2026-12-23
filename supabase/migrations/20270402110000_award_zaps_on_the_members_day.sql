-- PROPOSAL ONLY (Path B, Programs). Not applied anywhere. Additive and safe to run twice.
--
-- WHAT IS WRONG TODAY
-- A practice log is keyed to the MEMBER'S local day (practice_logs.logged_for, resolved from
-- profiles.home_timezone by lib/member-day.ts). Its Zap payout is capped per day by
-- award_zaps_atomic (20270322000000), which counts the UTC day. The two days disagree at the
-- edges. A member in Los Angeles who practises at 17:30 on Monday and again at 09:00 on Tuesday
-- has two different practice days, both inside one UTC day, so the Tuesday log is paid nothing
-- (zap_config practice_logged, daily_cap 1). East of UTC the opposite happens: two logs on one
-- local day that straddle UTC midnight are both paid. This is the same mismatch that
-- 20270345001200 repaired for Gems.
--
-- WHY A NEW NAME AND NOT TWO MORE ARGUMENTS
-- lib/zaps.ts calls award_zaps_atomic with five NAMED arguments. Adding a seven-argument
-- overload with defaults would make that existing call match two functions, which the API layer
-- refuses as ambiguous, and awardZapsForAction fails closed: nobody would be paid any Zaps.
-- A separate name cannot collide, so this file can be applied before or after the code changes.
--
-- The window is the caller's stated local day, bounded at both ends. An invalid time zone or
-- day raises instead of silently falling back to UTC.

create or replace function public.award_zaps_atomic_on_day(
  _profile    uuid,
  _action     text,
  _amount     integer,
  _daily_cap  integer,
  _metadata   jsonb,
  _day_key    text,
  _timezone   text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count     integer;
  v_day_start timestamptz;
  v_day_end   timestamptz;
begin
  if _amount is null or _amount <= 0 then
    return jsonb_build_object('awarded', false, 'capped', false);
  end if;
  if _day_key is null or _timezone is null then
    raise exception 'award_zaps_atomic_on_day needs the member day and its time zone';
  end if;

  v_day_start := (_day_key::date::timestamp at time zone _timezone);
  v_day_end   := ((_day_key::date + 1)::timestamp at time zone _timezone);

  -- The same lock key as award_zaps_atomic, so the two functions serialize against each other.
  perform pg_advisory_xact_lock(hashtextextended(_profile::text || ':' || _action, 0));

  if _daily_cap is not null then
    select count(*) into v_count
    from public.zap_transactions
    where profile_id = _profile and action_type = _action
      and created_at >= v_day_start and created_at < v_day_end;
    if v_count >= _daily_cap then
      return jsonb_build_object('awarded', false, 'capped', true);
    end if;
  end if;

  insert into public.zap_transactions (profile_id, action_type, amount, metadata)
  values (_profile, _action, _amount, coalesce(_metadata, '{}'::jsonb));

  return jsonb_build_object('awarded', true, 'capped', false);
end;
$$;

comment on function public.award_zaps_atomic_on_day(uuid, text, integer, integer, jsonb, text, text) is
  'award_zaps_atomic with the daily cap counted on the member''s own local day (_day_key yyyy-mm-dd in _timezone) instead of the UTC day. Same advisory lock. Service role only.';

revoke all on function public.award_zaps_atomic_on_day(uuid, text, integer, integer, jsonb, text, text)
  from public, anon, authenticated;
grant execute on function public.award_zaps_atomic_on_day(uuid, text, integer, integer, jsonb, text, text)
  to service_role;
