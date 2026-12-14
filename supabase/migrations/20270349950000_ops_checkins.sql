-- LIVE-3743 (owner 2026-12-14: "build out every element" a COO needs): the weekly check-in. The COO role
-- says "Weekly: COO and Janitor check-in on priorities, blockers and what gets built next", and there was
-- no place for that meeting. /admin/check-in builds the agenda from the numbers; these two tables hold
-- the record of each meeting.
--
--   ops_checkins        one row per week, named by its Monday: the three short lists (priorities, blockers,
--                       what gets built next), free notes, who was there, and a snapshot of that week's
--                       headline numbers (MRR, paying accounts, weekly hosts, new accounts, RSVPs) frozen
--                       when it was saved, so a past week shows what was true then
--   ops_checkin_items   the action items: text, owner, due date, done. Their own table, not a list inside
--                       the week's row, because an item outlives its week: "carried over" is one read of
--                       the rows with no done_at from an earlier week, and ticking one done changes one
--                       row without rewriting another week's record
--
-- Service role only (lib/ops/check-in.ts behind the Site Admin page gate): RLS on, no policies, anon and
-- authenticated revoked. Additive and idempotent. House style: no em or en dashes.

begin;

create table if not exists public.ops_checkins (
  week_start    date primary key check (extract(isodow from week_start) = 1),
  priorities    text[] not null default '{}' check (cardinality(priorities) <= 20),
  blockers      text[] not null default '{}' check (cardinality(blockers) <= 20),
  build_next    text[] not null default '{}' check (cardinality(build_next) <= 20),
  notes         text check (notes is null or char_length(notes) <= 8000),
  attendee_ids  uuid[] not null default '{}' check (cardinality(attendee_ids) <= 50),
  snapshot      jsonb not null default '{}'::jsonb check (jsonb_typeof(snapshot) = 'object' and pg_column_size(snapshot) <= 8000),
  created_by    uuid references public.profiles(id) on delete set null,
  updated_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists ops_checkins_created_by_idx on public.ops_checkins (created_by);
create index if not exists ops_checkins_updated_by_idx on public.ops_checkins (updated_by);

create table if not exists public.ops_checkin_items (
  id                uuid primary key default gen_random_uuid(),
  week_start        date not null references public.ops_checkins(week_start) on delete cascade,
  body              text not null check (char_length(body) between 1 and 500),
  owner_profile_id  uuid references public.profiles(id) on delete set null,
  due_on            date,
  done_at           timestamptz,
  done_by           uuid references public.profiles(id) on delete set null,
  sort              integer not null default 0,
  created_by        uuid references public.profiles(id) on delete set null,
  created_at        timestamptz not null default now()
);

create index if not exists ops_checkin_items_week_idx on public.ops_checkin_items (week_start, sort);
create index if not exists ops_checkin_items_open_idx on public.ops_checkin_items (week_start) where done_at is null;
create index if not exists ops_checkin_items_owner_idx on public.ops_checkin_items (owner_profile_id);
create index if not exists ops_checkin_items_done_by_idx on public.ops_checkin_items (done_by);
create index if not exists ops_checkin_items_created_by_idx on public.ops_checkin_items (created_by);

comment on table public.ops_checkins is 'LIVE-3743: one weekly check-in between the COO and the Janitor, named by its Monday. Service role only.';
comment on table public.ops_checkin_items is 'LIVE-3743: an action item from a weekly check-in. Open ones carry over to later weeks. Service role only.';

alter table public.ops_checkins enable row level security;
alter table public.ops_checkin_items enable row level security;
revoke all on table public.ops_checkins from public, anon, authenticated;
revoke all on table public.ops_checkin_items from public, anon, authenticated;
grant all on public.ops_checkins to service_role;
grant all on public.ops_checkin_items to service_role;

commit;
