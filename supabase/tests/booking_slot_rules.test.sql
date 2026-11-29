-- BOOK-016: a schedule carries a start-time step and a daily cap, a service carries its own notice and
-- window, and each is limited to what the app offers.
begin;
select plan(9);

insert into public.entities (id, key, name, kind)
select gen_random_uuid(), 'labs', 'Labs', 'for_profit'
where not exists (select 1 from public.entities where key = 'labs');

insert into public.spaces (id, slug, name, type, entity_id, status, visibility) values
  ('00000000-0000-4000-b016-00000000000a', 'book016-space', 'BOOK-016 Space', 'business',
   (select id from public.entities where key = 'labs' limit 1), 'active', 'network');

select has_column('public', 'space_availability_schedules', 'start_increment_minutes', 'a schedule has a start-time step');
select has_column('public', 'space_availability_schedules', 'max_bookings_per_day', 'a schedule has a daily cap');
select has_column('public', 'space_service_types', 'min_notice_minutes', 'a service has its own notice');
select has_column('public', 'space_service_types', 'booking_window_days', 'a service has its own window');

select throws_ok(
  $$ insert into public.space_availability_schedules (space_id, start_increment_minutes)
     values ('00000000-0000-4000-b016-00000000000a', 7) $$,
  '23514',
  null,
  'a start-time step the app does not offer is refused'
);

select throws_ok(
  $$ insert into public.space_availability_schedules (space_id, max_bookings_per_day)
     values ('00000000-0000-4000-b016-00000000000a', 0) $$,
  '23514',
  null,
  'a daily cap of zero is refused'
);

select throws_ok(
  $$ insert into public.space_service_types (space_id, name, booking_window_days)
     values ('00000000-0000-4000-b016-00000000000a', 'Too far', 400) $$,
  '23514',
  null,
  'a booking window past a year is refused'
);

select lives_ok(
  $$ insert into public.space_availability_schedules (space_id, start_increment_minutes, max_bookings_per_day)
     values ('00000000-0000-4000-b016-00000000000a', 15, 4) $$,
  'a schedule with a 15 minute step and a cap of 4 saves'
);

select lives_ok(
  $$ insert into public.space_service_types (space_id, name, min_notice_minutes, booking_window_days)
     values ('00000000-0000-4000-b016-00000000000a', 'Intro call', 1440, 30) $$,
  'a service with a day of notice and a 30 day window saves'
);

select * from finish();
rollback;
