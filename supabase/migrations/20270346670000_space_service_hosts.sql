-- BOOK-019 (Space booking audit, 2026-11-21): a service can be booked with any of several team members.
-- Before this a Space had one implicit host: one booking at a time, whoever was on the team.
--
--   space_service_type_hosts          who can take a service (one row per service and team member)
--   space_service_types.host_mode     'turns'    one of the hosts takes each booking, by turns, so two
--                                                hosts can each be booked at the same time
--                                     'together' every host attends each booking, so a time is booked once
--                                     null       no hosts set: one booking at a time, as today
--   space_bookings.host_profile_id    the host a 'turns' booking was given to. Null for every booking
--                                     today, for a service with no hosts, and for a 'together' booking.
--
-- THE DOUBLE-BOOKING LOCK (BOOK-004) is rebuilt to know about hosts. It refused any two live bookings of
-- one Space whose times overlap. Now it refuses two that overlap AND share a host, where "no host" counts
-- as one shared host. So every booking that exists today, and every booking without a host, is locked
-- exactly as before; only two bookings given to two DIFFERENT hosts may overlap. A reschedule may still
-- overlap its own chain. The new lock is added before the old one is dropped, in this one transaction,
-- so the table is never without a lock. The older same-start guard (space_bookings_one_active_per_slot,
-- unique on space_id and starts_at) is rebuilt the same way: one live booking per start time PER HOST,
-- "no host" again counting as one shared host, new index first, old one dropped after. Whether a hosted booking may sit beside a hostless one is an app
-- rule (lib/spaces/booking.ts refuses it), the way buffers are.
--
-- Additive for data: no row changes. Code is FAIL-SOFT without it (a database without these reads as "no
-- hosts"). Access is unchanged: RLS on with no policy, so service-role reads and writes only.

create table if not exists public.space_service_type_hosts (
  id              uuid primary key default gen_random_uuid(),
  space_id        uuid not null references public.spaces(id) on delete cascade,
  service_type_id uuid not null references public.space_service_types(id) on delete cascade,
  profile_id      uuid not null references public.profiles(id) on delete cascade,
  sort_order      smallint not null default 0,
  created_at      timestamptz not null default now(),
  unique (service_type_id, profile_id)
);

comment on table public.space_service_type_hosts is
  'The team members who can take a bookable service (BOOK-019). Read with space_service_types.host_mode. Writes are service-role only via setServiceHosts (gated on canEditProfile).';

create index if not exists space_service_type_hosts_space_idx on public.space_service_type_hosts (space_id);
create index if not exists space_service_type_hosts_profile_idx on public.space_service_type_hosts (profile_id);

alter table public.space_service_type_hosts enable row level security;
revoke all on public.space_service_type_hosts from anon, authenticated;

alter table public.space_service_types add column if not exists host_mode text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'space_service_types_host_mode_check'
      and conrelid = 'public.space_service_types'::regclass
  ) then
    alter table public.space_service_types
      add constraint space_service_types_host_mode_check
      check (host_mode is null or host_mode in ('turns', 'together'));
  end if;
end $$;

comment on column public.space_service_types.host_mode is
  'How a service with hosts is booked (BOOK-019): turns = one host takes each booking, together = every host attends. Null = no hosts.';

alter table public.space_bookings
  add column if not exists host_profile_id uuid references public.profiles(id) on delete set null;

comment on column public.space_bookings.host_profile_id is
  'The host a by-turns booking was given to (BOOK-019). Null for a booking with no host. Two live bookings may overlap only when their hosts differ (space_bookings_no_overlap_per_host).';

create index if not exists space_bookings_host_idx
  on public.space_bookings (host_profile_id) where host_profile_id is not null;

-- The same-start index is built BEFORE the per-host lock so Postgres checks it first, as it did before:
-- two bookings at the exact same start still fail as a duplicate (23505), the error the existing
-- guest-confirm test pins.
create unique index if not exists space_bookings_one_active_per_slot_per_host
  on public.space_bookings (space_id, (coalesce(host_profile_id, '00000000-0000-0000-0000-000000000000'::uuid)), starts_at)
  where status in ('confirmed', 'pending');

drop index if exists public.space_bookings_one_active_per_slot;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'space_bookings_no_overlap_per_host'
      and conrelid = 'public.space_bookings'::regclass
  ) then
    alter table public.space_bookings
      add constraint space_bookings_no_overlap_per_host
      exclude using gist (
        space_id with =,
        (coalesce(host_profile_id, '00000000-0000-0000-0000-000000000000'::uuid)) with =,
        tstzrange(starts_at, ends_at, '[)') with &&,
        chain_id with <>
      ) where (status in ('confirmed', 'pending'));
  end if;
  if exists (
    select 1 from pg_constraint
    where conname = 'space_bookings_no_overlap'
      and conrelid = 'public.space_bookings'::regclass
  ) then
    alter table public.space_bookings drop constraint space_bookings_no_overlap;
  end if;
end $$;
