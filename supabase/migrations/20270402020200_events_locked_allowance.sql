-- Events: count and write under one lock, so an allowance cannot be passed by two requests at once.
--
-- WHAT IS WRONG TODAY. createEvent counts a host's upcoming events in one request and inserts in
-- another (memberEventAllowanceOk and checkSpaceEventMeter, app/(main)/events/actions.ts). An RSVP
-- counts the people going in one request and writes the seat in another (checkEventGuestMeter).
-- Two requests for the last place both read the same count and both pass. Nothing bites yet,
-- because every one of these allowances waits on the feature gates. This closes the gap before
-- they are switched on.
--
-- WHAT THIS ADDS. Nothing here holds a number. The app passes the limit it read from the one
-- allowance seam, or null for no limit, exactly as qr_codes_create_within_cap does.
--
--   1. events_create_within_allowance   one advisory lock per meter owner, then count, then insert
--      the whole set or none of it.
--        _space set    the Space meter (space_events): upcoming events that Space hosts
--        _space null   the member meter (event_create): the host's upcoming personal gatherings,
--                      a repeating series counted once
--      A request key makes a retry safe: the second call returns the first call's events.
--   2. event_rsvp_within_guest_allowance + a trigger   the member's own write, on the member's own
--      session, so row security and every existing seat guard still decide. The function carries the
--      limit into the transaction, and the trigger counts under the SAME events row lock the capacity
--      trigger takes, then seats the member or puts them on the waitlist.
--
-- WHAT IT NEVER DOES. It never moves, hides or removes an event or a seat that already exists. A
-- host over a smaller allowance after a plan change keeps everything and is only refused the next one.
--
-- A write that does not come through these functions behaves exactly as before. The app falls back
-- to its present count-then-write when the functions are not installed.
--
-- Additive and safe to re-run. Undo:
--   drop trigger if exists trg_f_event_rsvps_guest_allowance on public.event_rsvps;
--   drop function if exists public.enforce_event_guest_allowance();
--   drop function if exists public.event_rsvp_within_guest_allowance(uuid, integer, boolean);
--   drop function if exists public.events_create_within_allowance(uuid, uuid, integer, text, jsonb);
--   drop table if exists public.event_create_requests;

-- ── 1. Creating events ──────────────────────────────────────────────────────────────────────────

create table if not exists public.event_create_requests (
  request_key     text primary key,
  host_profile_id uuid not null,
  space_id        uuid,
  event_ids       uuid[] not null,
  created_at      timestamptz not null default now()
);

comment on table public.event_create_requests is
  'One row per create request that carried a key, written in the same transaction as its events by events_create_within_allowance. A retry with the same key gets the same events back. Server only.';

alter table public.event_create_requests enable row level security;
revoke all on table public.event_create_requests from public, anon, authenticated;
grant select, insert on table public.event_create_requests to service_role;

create or replace function public.events_create_within_allowance(
  _host        uuid,
  _space       uuid,
  _limit       integer,
  _request_key text,
  _events      jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_wanted integer;
  v_used   integer;
  v_keys   integer;
  v_cols   text;
  v_known  integer;
  v_ids    uuid[];
  v_prior  public.event_create_requests;
begin
  if _host is null or jsonb_typeof(_events) is distinct from 'array' or jsonb_array_length(_events) = 0 then
    raise exception 'a host and at least one event are required' using errcode = '22023';
  end if;
  -- Every row must sit on the meter this call locks and counts.
  if exists (
    select 1 from jsonb_array_elements(_events) e
    where jsonb_typeof(e.value) is distinct from 'object'
       or (e.value ->> 'host_id') is distinct from _host::text
       or (e.value ->> 'host_space_id') is distinct from _space::text
  ) then
    raise exception 'every event must name this host and this hosting Space' using errcode = '22023';
  end if;

  -- One writer at a time per meter owner. Released when the transaction ends. Each statement below
  -- takes a fresh snapshot, so whoever waited here counts what the first writer committed.
  perform pg_advisory_xact_lock(pg_catalog.hashtextextended(
    case when _space is not null then 'space_events:space:' || _space::text
         else 'event_create:member:' || _host::text end, 0));

  if _request_key is not null then
    select * into v_prior from public.event_create_requests where request_key = _request_key;
    if found then
      if v_prior.host_profile_id = _host and v_prior.space_id is not distinct from _space then
        return jsonb_build_object('status', 'replayed', 'ids', pg_catalog.to_jsonb(v_prior.event_ids));
      end if;
      return jsonb_build_object('status', 'key_taken');
    end if;
  end if;

  if _limit is not null then
    if _space is not null then
      -- The Space meter, as checkSpaceEventMeter counts it: every upcoming row, none folded.
      select count(*) into v_used from public.events e
      where e.host_space_id = _space
        and e.removed_at is null
        and e.is_cancelled is not true
        and e.starts_at >= pg_catalog.now();
      v_wanted := jsonb_array_length(_events);
    else
      -- The member meter, as memberEventAllowanceOk counts it: personal gatherings still ahead by
      -- their real instant (starts_at holds the wall clock in the event's own zone), a series once,
      -- a cancelled date still holding its place.
      with upcoming as (
        select coalesce(e.parent_event_id, e.id)::text as series
        from public.events e
        where e.host_id = _host
          and e.host_space_id is null
          and e.starts_at >= pg_catalog.now() - interval '14 hours'
          and (e.starts_at at time zone 'UTC') at time zone coalesce(
                (select z.name from pg_catalog.pg_timezone_names z where z.name = e.time_zone),
                'America/Los_Angeles') >= pg_catalog.now()
      ), adding as (
        select distinct coalesce(n.value ->> 'parent_event_id', 'new:' || n.ordinality::text) as series
        from jsonb_array_elements(_events) with ordinality n
      )
      select (select count(distinct series) from upcoming),
             (select count(*) from adding a where a.series not in (select u.series from upcoming u))
        into v_used, v_wanted;
    end if;
    if v_used + v_wanted > _limit then
      return jsonb_build_object('status', 'over_allowance', 'used', v_used, 'wanted', v_wanted);
    end if;
  end if;

  -- The columns are the keys the caller sent, so a column left out keeps its default. Every row
  -- must send the same keys, and every key must be a real column: nothing is dropped in silence.
  select count(distinct k.key) into v_keys
  from jsonb_array_elements(_events) e, jsonb_object_keys(e.value) k(key);
  if exists (
    select 1 from jsonb_array_elements(_events) e
    where (select count(*) from jsonb_object_keys(e.value)) <> v_keys
  ) then
    raise exception 'every event must carry the same columns' using errcode = '22023';
  end if;
  select string_agg(pg_catalog.quote_ident(a.attname), ', ' order by a.attnum), count(*)
    into v_cols, v_known
  from pg_catalog.pg_attribute a
  where a.attrelid = 'public.events'::regclass
    and a.attnum > 0
    and not a.attisdropped
    and a.attgenerated = ''
    and a.attname in (
      select k.key from jsonb_array_elements(_events) e, jsonb_object_keys(e.value) k(key));
  if v_known is distinct from v_keys then
    raise exception 'an event carries a column that events does not have' using errcode = '22023';
  end if;

  execute pg_catalog.format(
    'with made as (insert into public.events (%1$s) '
    'select %1$s from jsonb_populate_recordset(null::public.events, $1) returning id) '
    'select array_agg(id) from made', v_cols)
    into v_ids using _events;

  if _request_key is not null then
    insert into public.event_create_requests (request_key, host_profile_id, space_id, event_ids)
    values (_request_key, _host, _space, v_ids);
  end if;
  return jsonb_build_object('status', 'created', 'ids', pg_catalog.to_jsonb(v_ids));
end;
$$;

comment on function public.events_create_within_allowance(uuid, uuid, integer, text, jsonb) is
  'Creates one or more events for a hosting Space (or a member''s personal events when _space is null) under one advisory lock per meter owner, all or nothing. The app passes the limit; null means no limit. A request key returns the first call''s events on a retry. Called by lib/events/locked-allowance.ts through the service-role client only.';

revoke execute on function public.events_create_within_allowance(uuid, uuid, integer, text, jsonb) from public, anon, authenticated;
grant execute on function public.events_create_within_allowance(uuid, uuid, integer, text, jsonb) to service_role;

-- ── 2. Guests per event ─────────────────────────────────────────────────────────────────────────

create or replace function public.enforce_event_guest_allowance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_setting text := pg_catalog.current_setting('frequency.event_guest_limit', true);
  v_going   integer;
begin
  -- No limit travels with this write: today's behaviour, untouched.
  if v_setting is null or v_setting !~ '^[0-9]{1,9}$' then
    return NEW;
  end if;
  -- Only a move INTO going asks. Nobody already going is ever moved.
  if NEW.status = 'going' and (TG_OP = 'INSERT' or OLD.status is distinct from 'going') then
    -- The same lock the capacity trigger takes, so every seat writer for this event waits in one line.
    perform 1 from public.events where id = NEW.event_id for update;
    -- As checkEventGuestMeter counts it: everyone whose answer is going.
    select count(*) into v_going
      from public.event_rsvps
     where event_id = NEW.event_id
       and status = 'going'
       and id <> NEW.id;
    if v_going >= v_setting::integer then
      NEW.status := 'waitlist';
    end if;
  end if;
  return NEW;
end;
$$;

comment on function public.enforce_event_guest_allowance() is
  'BEFORE INSERT OR UPDATE on event_rsvps. When event_rsvp_within_guest_allowance has carried a guest limit into the transaction, counts the people going under the events row lock and writes waitlist instead of going once the limit is reached. Does nothing for any other write. Not an RPC.';

revoke execute on function public.enforce_event_guest_allowance() from public, anon, authenticated;

-- Named to run after trg_enforce_event_rsvp_capacity (a full room decides first) and before
-- trg_z_event_rsvps_waitlisted_at (which stamps the place in the queue).
drop trigger if exists trg_f_event_rsvps_guest_allowance on public.event_rsvps;
create trigger trg_f_event_rsvps_guest_allowance
  before insert or update on public.event_rsvps
  for each row execute function public.enforce_event_guest_allowance();

create or replace function public.event_rsvp_within_guest_allowance(
  _event   uuid,
  _limit   integer,
  _pending boolean
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_me     uuid := private.get_my_profile_id();
  v_row    public.event_rsvps;
  v_status text;
  v_exists boolean;
begin
  if v_me is null or _event is null then
    raise exception 'sign in to answer an event' using errcode = '42501';
  end if;

  select * into v_row from public.event_rsvps where event_id = _event and profile_id = v_me;
  v_exists := found;  -- kept, because the perform below sets FOUND again
  -- The same request again: the answer already stands, so nothing is written.
  if v_exists and v_row.status in ('going', 'waitlist') then
    return jsonb_build_object('status', v_row.status, 'replayed', true);
  end if;

  -- Only for this transaction. The trigger above reads it.
  perform pg_catalog.set_config('frequency.event_guest_limit', coalesce(_limit::text, ''), true);
  if v_exists then
    update public.event_rsvps
       set status = 'going',
           approval_status = case when coalesce(_pending, false) and approval_status <> 'pending'
                                  then 'pending' else approval_status end
     where id = v_row.id
    returning status into v_status;
  else
    begin
      insert into public.event_rsvps (event_id, profile_id, status, approval_status)
      values (_event, v_me, 'going', case when coalesce(_pending, false) then 'pending' else 'none' end)
      returning status into v_status;
    exception when unique_violation then
      -- The member's other tab wrote the row first.
      select status into v_status from public.event_rsvps where event_id = _event and profile_id = v_me;
      perform pg_catalog.set_config('frequency.event_guest_limit', '', true);
      return jsonb_build_object('status', v_status, 'replayed', true);
    end;
  end if;
  perform pg_catalog.set_config('frequency.event_guest_limit', '', true);
  return jsonb_build_object('status', v_status, 'replayed', false);
end;
$$;

comment on function public.event_rsvp_within_guest_allowance(uuid, integer, boolean) is
  'The signed-in member says yes to an event, on their own session, with the guest limit the app read from the allowance seam (null for none). Row security and every seat guard apply as for a direct write. Past the limit the answer is stored as waitlist. Called by lib/events/locked-allowance.ts.';

revoke execute on function public.event_rsvp_within_guest_allowance(uuid, integer, boolean) from public, anon;
grant execute on function public.event_rsvp_within_guest_allowance(uuid, integer, boolean) to authenticated, service_role;
