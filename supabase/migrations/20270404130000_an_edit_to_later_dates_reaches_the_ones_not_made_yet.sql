-- "THIS AND ALL FUTURE DATES" REACHES THE DATES THAT DO NOT EXIST YET (LIVE-4816).
--
-- A repeating event keeps about sixty days of real dates and makes more every night, copying its first date. An edit
-- made from a later date therefore stopped at the dates that existed, and every newer one came back with the old
-- time, place and price. One row here is one such edit: what the event is from that day on. The nightly run reads the
-- latest row on or before the day it is making, and the first date when there is none.
--
-- content holds the edited date's own columns, a private address and an online link among them, so only the server
-- reads this table. journey_id is a column of its own so that deleting a Journey clears it here as it does on events.
--
-- Apply before or after the code: until the table exists new dates follow the first date, as they do today.
-- Safe to run twice.
-- ROLLBACK: drop table public.event_series_edits;

begin;

create table if not exists public.event_series_edits (
  anchor_id  uuid not null references public.events(id) on delete cascade,
  from_day   date not null,
  content    jsonb not null check (jsonb_typeof(content) = 'object'),
  journey_id uuid references public.journey_plans(id) on delete set null,
  clock_ms   integer not null check (clock_ms >= 0 and clock_ms < 86400000),
  length_ms  bigint check (length_ms >= 0),
  updated_at timestamptz not null default now(),
  primary key (anchor_id, from_day)
);

create index if not exists event_series_edits_journey_idx on public.event_series_edits (journey_id)
  where journey_id is not null;

comment on table public.event_series_edits is
  'What a repeating event is from one day on, for the dates not made yet. Written when a host saves "this and all future dates". Server only.';

alter table public.event_series_edits enable row level security;
revoke all on public.event_series_edits from public, anon, authenticated;
grant select, insert, update, delete on public.event_series_edits to service_role;

commit;
