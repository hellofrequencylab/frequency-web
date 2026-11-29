-- BOOK-016 (Space booking audit, 2026-11-21): three limits every booking tool has and Space booking lacked.
--
--   space_availability_schedules.start_increment_minutes  a slot starts every N minutes (5, 10, 15, 20, 30
--       or 60), whatever its length. Null = one slot straight after another (a 45 minute service starts at
--       9:00, 9:45, 10:30), which is how every Space behaves today.
--   space_availability_schedules.max_bookings_per_day     once this many bookings start on a day, that day
--       offers nothing more. Null = no cap.
--   space_service_types.min_notice_minutes                this service's own minimum notice. Null = the
--       Space's scheduling rule.
--   space_service_types.booking_window_days               how many days out this service can be booked.
--       Null = the Space's scheduling rule.
--
-- Additive and idempotent. Every column is nullable and null keeps today's behavior, so no row changes.
-- Code is FAIL-SOFT without it (lib/spaces/booking.ts reads and writes the older columns when these are
-- absent), so the app runs the same before and after apply. Access is unchanged: RLS on, service-role
-- reads and writes only.

alter table public.space_availability_schedules
  add column if not exists start_increment_minutes integer,
  add column if not exists max_bookings_per_day integer;

alter table public.space_service_types
  add column if not exists min_notice_minutes integer,
  add column if not exists booking_window_days integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'space_availability_schedules_start_increment_check'
      and conrelid = 'public.space_availability_schedules'::regclass
  ) then
    alter table public.space_availability_schedules
      add constraint space_availability_schedules_start_increment_check
      check (start_increment_minutes is null or start_increment_minutes in (5, 10, 15, 20, 30, 60));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'space_availability_schedules_max_per_day_check'
      and conrelid = 'public.space_availability_schedules'::regclass
  ) then
    alter table public.space_availability_schedules
      add constraint space_availability_schedules_max_per_day_check
      check (max_bookings_per_day is null or max_bookings_per_day between 1 and 50);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'space_service_types_min_notice_check'
      and conrelid = 'public.space_service_types'::regclass
  ) then
    alter table public.space_service_types
      add constraint space_service_types_min_notice_check
      check (min_notice_minutes is null or min_notice_minutes between 0 and 43200);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'space_service_types_booking_window_check'
      and conrelid = 'public.space_service_types'::regclass
  ) then
    alter table public.space_service_types
      add constraint space_service_types_booking_window_check
      check (booking_window_days is null or booking_window_days between 1 and 365);
  end if;
end $$;

comment on column public.space_availability_schedules.start_increment_minutes is
  'A slot starts every this many minutes (BOOK-016): 5, 10, 15, 20, 30 or 60. Null = one slot straight after another.';
comment on column public.space_availability_schedules.max_bookings_per_day is
  'The most bookings one day takes (BOOK-016), 1 to 50. Null = no cap.';
comment on column public.space_service_types.min_notice_minutes is
  'This service''s own minimum notice in minutes (BOOK-016). Null = the Space''s scheduling rule.';
comment on column public.space_service_types.booking_window_days is
  'How many days out this service can be booked (BOOK-016), 1 to 365. Null = the Space''s scheduling rule.';
