-- REWARD NOTICES: one accepted send per event identity, counted per month under one lock (Path B
-- decisions 2026-12-21, answer 3: space_reward_notices, "unique accepted sends per billing month;
-- retries must reuse the event identity"). PROPOSAL: drafted and tested on a disposable local database
-- only (test/local-db/space_meter_caps.py). Nothing here is applied to any real database.
--
-- A reward notice is a message Regulars sends a member about their card (today the "one stamp away"
-- push, lib/loyalty/visit.ts). Until now nothing counted them. This is the count: one row per notice a
-- Space had accepted for sending, keyed by the event that caused it, so the same event sent twice (a
-- retried request, a replayed job) is one row and one unit of the month's allowance.
--
-- space_reward_notice_accept() takes a transaction lock for the Space, and then, in this order:
--   replayed   a row with this event identity is already there: nothing is written, nothing is counted
--   over_cap   the month already holds the cap: nothing is written, used = that count
--   accepted   the row is written and counts toward the month it names
-- THE CAP IS APP POLICY: the caller passes the number its seam resolved (spaceAllowanceVerdict), or
-- null for no limit. The month is the caller's too (the first day of the calendar month, UTC, the same
-- window the bookings and campaigns meters use).
--
-- space_reward_notice_release() gives the place back when the notice was accepted but then not sent
-- (the member has that kind of push switched off), so a notice nobody received does not use allowance.
--
-- Rows are a count and nothing else: no message text, no member id. A Space that moves to a lower plan
-- keeps every row; only the next notice past the lower number is refused.
--
-- SERVICE ROLE ONLY: RLS on, no policy, default grants revoked. Additive and idempotent. ROLLBACK:
--   drop function if exists public.space_reward_notice_release(uuid, text);
--   drop function if exists public.space_reward_notice_accept(uuid, text, integer, date);
--   drop table if exists public.space_reward_notices;

begin;

create table if not exists public.space_reward_notices (
  id           uuid        primary key default gen_random_uuid(),
  space_id     uuid        not null references public.spaces(id) on delete cascade,
  event_key    text        not null check (length(event_key) between 1 and 200),
  period_start date        not null,
  created_at   timestamptz not null default now(),
  constraint space_reward_notices_one_per_event unique (space_id, event_key)
);
-- The unique key leads with space_id, so the foreign key is indexed by it. This one serves the count.
create index if not exists space_reward_notices_space_period_idx
  on public.space_reward_notices (space_id, period_start);

alter table public.space_reward_notices enable row level security;
revoke all on table public.space_reward_notices from public, anon, authenticated;
grant select, insert, update, delete on table public.space_reward_notices to service_role;
comment on table public.space_reward_notices is
  'One row per reward notice a Space had accepted for sending, keyed by the event that caused it (unique per Space), with the month it counts toward. The space_reward_notices meter counts these. Holds no message text and no member id. Service role only (RLS on, no policy).';

create or replace function public.space_reward_notice_accept(
  _space        uuid,
  _event_key    text,
  _cap          integer,
  _period_start date
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_used integer;
begin
  if _space is null or _event_key is null or length(_event_key) not between 1 and 200 or _period_start is null then
    raise exception 'a Space, an event identity and a month are required' using errcode = '22023';
  end if;

  -- One writer at a time per Space for this meter. Whoever waited here counts what the first wrote.
  perform pg_advisory_xact_lock(hashtextextended('space_meter:space:' || _space::text || ':space_reward_notices', 0));

  if exists (select 1 from public.space_reward_notices n where n.space_id = _space and n.event_key = _event_key) then
    return jsonb_build_object('status', 'replayed');
  end if;

  select count(*) into v_used
    from public.space_reward_notices n
   where n.space_id = _space and n.period_start = _period_start;
  if _cap is not null and v_used >= _cap then
    return jsonb_build_object('status', 'over_cap', 'used', v_used);
  end if;

  insert into public.space_reward_notices (space_id, event_key, period_start)
  values (_space, _event_key, _period_start);
  return jsonb_build_object('status', 'accepted', 'used', v_used + 1);
end;
$$;
revoke all on function public.space_reward_notice_accept(uuid, text, integer, date) from public, anon, authenticated;
grant execute on function public.space_reward_notice_accept(uuid, text, integer, date) to service_role;
comment on function public.space_reward_notice_accept(uuid, text, integer, date) is
  'Accepts one reward notice for a Space under a per-Space lock: replayed when the event identity is already recorded, over_cap when the month holds the cap the app passed (null = no limit), else writes the row. Called by lib/spaces/counted-meters.ts (acceptRewardNotice) through the service-role client only.';

create or replace function public.space_reward_notice_release(_space uuid, _event_key text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_gone integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('space_meter:space:' || _space::text || ':space_reward_notices', 0));
  delete from public.space_reward_notices n where n.space_id = _space and n.event_key = _event_key;
  get diagnostics v_gone = row_count;
  return v_gone > 0;
end;
$$;
revoke all on function public.space_reward_notice_release(uuid, text) from public, anon, authenticated;
grant execute on function public.space_reward_notice_release(uuid, text) to service_role;
comment on function public.space_reward_notice_release(uuid, text) is
  'Gives back the place of a reward notice that was accepted and then not sent. Service role only.';

commit;
