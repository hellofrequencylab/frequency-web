-- Fictional calendar for the browser exercise. Reads and writes still cross the local SQL bridge.
alter table space_bookings
  add column note text, add column answers jsonb, add column cancel_reason text,
  add column guest_name text, add column guest_email text, add column guest_confirm_token text,
  add column guest_confirm_expires_at timestamptz, add column guest_confirmed_at timestamptz,
  add column guest_opt_in boolean, add column booker_time_zone text,
  add column host_profile_id uuid, add column meeting_join_url text, add column room_key text;
create table space_availability (
  id uuid primary key default gen_random_uuid(), space_id uuid, weekday integer, start_minute integer,
  end_minute integer, slot_minutes integer, timezone text, service_type_id uuid
);
create table space_availability_schedules (
  id uuid primary key, space_id uuid, timezone text, buffer_before_minutes int, buffer_after_minutes int,
  min_notice_minutes int, booking_window_days int, start_increment_minutes int, max_bookings_per_day int,
  active boolean, created_at timestamptz
);
create table space_calendar_entries (
  id uuid primary key, space_id uuid, starts_at timestamptz, ends_at timestamptz, time_zone text,
  blocks_time boolean, status text, recurrence_rule jsonb, exception_dates date[], removed_at timestamptz
);
-- Extend the vacancy-alert foreign key target from base.sql, retaining its identity.
alter table public.space_service_types
  add column space_id uuid, add column name text, add column description text,
  add column duration_minutes int, add column price_cents int, add column active boolean,
  add column sort_order int, add column product_id uuid, add column questions jsonb,
  add column location_kind text, add column location_value text, add column min_notice_minutes int,
  add column booking_window_days int, add column meeting_provider text, add column room_key text,
  add column host_mode text;
create table space_service_type_hosts (space_id uuid, service_type_id uuid, profile_id uuid, sort_order int);
grant select on space_availability, space_availability_schedules, space_calendar_entries,
  space_service_types, space_service_type_hosts to service_role;
create table network_central_admins (parent_space_id uuid, profile_id uuid);
grant select on network_central_admins to service_role;
