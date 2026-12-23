-- BOOK-019: a service carries its hosts, a booking carries the host it was given to, and the
-- double-booking lock refuses an overlap for one host (or for no host) while two hosts may overlap.
begin;
select plan(12);

insert into public.entities (id, key, name, kind)
select gen_random_uuid(), 'labs', 'Labs', 'for_profit'
where not exists (select 1 from public.entities where key = 'labs');

insert into public.spaces (id, slug, name, type, entity_id, status, visibility) values
  ('00000000-0000-4000-b019-00000000000a', 'book019-space', 'BOOK-019 Space', 'business',
   (select id from public.entities where key = 'labs' limit 1), 'active', 'network');

insert into auth.users (id, email) values
  ('00000000-0000-4000-b019-0000000000a1', 'book019-host-a@example.com'),
  ('00000000-0000-4000-b019-0000000000a2', 'book019-host-b@example.com');
insert into public.profiles (id, handle, display_name) values
  ('00000000-0000-4000-b019-0000000000a1', 'book019-host-a', 'Host A'),
  ('00000000-0000-4000-b019-0000000000a2', 'book019-host-b', 'Host B')
on conflict (id) do nothing;

select has_table('public', 'space_service_type_hosts', 'a service has a hosts table');
select has_column('public', 'space_service_types', 'host_mode', 'a service says how its hosts are booked');
select has_column('public', 'space_bookings', 'host_profile_id', 'a booking carries its host');

select ok(
  not has_table_privilege('authenticated', 'public.space_service_type_hosts', 'SELECT')
    and not has_table_privilege('anon', 'public.space_service_type_hosts', 'SELECT'),
  'the hosts table is not readable by the browser roles'
);

select throws_ok(
  $$ insert into public.space_service_types (space_id, name, host_mode)
     values ('00000000-0000-4000-b019-00000000000a', 'Bad mode', 'whoever') $$,
  '23514',
  null,
  'an unknown host mode is refused'
);

insert into public.space_bookings (space_id, starts_at, ends_at, status, guest_name, guest_email, host_profile_id) values
  ('00000000-0000-4000-b019-00000000000a', '2030-02-05 18:00+00', '2030-02-05 19:00+00', 'confirmed', 'Guest', 'guest@example.com',
   '00000000-0000-4000-b019-0000000000a1');

select lives_ok(
  $$ insert into public.space_bookings (space_id, starts_at, ends_at, status, guest_name, guest_email, host_profile_id) values
     ('00000000-0000-4000-b019-00000000000a', '2030-02-05 18:00+00', '2030-02-05 19:00+00', 'confirmed', 'Guest', 'second-guest@example.com',
      '00000000-0000-4000-b019-0000000000a2') $$,
  'two hosts can each be booked at the same time'
);

select throws_ok(
  $$ insert into public.space_bookings (space_id, starts_at, ends_at, status, guest_name, guest_email, host_profile_id) values
     ('00000000-0000-4000-b019-00000000000a', '2030-02-05 18:30+00', '2030-02-05 19:30+00', 'pending', 'Guest', 'guest@example.com',
      '00000000-0000-4000-b019-0000000000a1') $$,
  '23P01',
  null,
  'one host cannot hold two bookings that overlap'
);

insert into public.space_bookings (space_id, starts_at, ends_at, status, guest_name, guest_email) values
  ('00000000-0000-4000-b019-00000000000a', '2030-02-06 18:00+00', '2030-02-06 19:00+00', 'confirmed', 'Guest', 'guest@example.com');

select throws_ok(
  $$ insert into public.space_bookings (space_id, starts_at, ends_at, status, guest_name, guest_email) values
     ('00000000-0000-4000-b019-00000000000a', '2030-02-06 18:30+00', '2030-02-06 19:00+00', 'confirmed', 'Guest', 'guest@example.com') $$,
  '23P01',
  null,
  'two bookings with no host still cannot overlap, as before'
);

select lives_ok(
  $$ insert into public.space_bookings (space_id, starts_at, ends_at, status, guest_name, guest_email) values
     ('00000000-0000-4000-b019-00000000000a', '2030-02-06 19:00+00', '2030-02-06 19:30+00', 'confirmed', 'Guest', 'guest@example.com') $$,
  'a booking that starts when another ends is still allowed'
);

select ok(
  not exists (select 1 from pg_constraint where conname = 'space_bookings_no_overlap' and conrelid = 'public.space_bookings'::regclass),
  'the old lock is gone'
);
select ok(
  exists (select 1 from pg_constraint where conname = 'space_bookings_no_overlap_per_host' and conrelid = 'public.space_bookings'::regclass),
  'the per-host lock is in place'
);
select ok(
  to_regclass('public.space_bookings_one_active_per_slot') is null
    and to_regclass('public.space_bookings_one_active_per_slot_per_host') is not null,
  'the same-start guard is per host too'
);

select * from finish();
rollback;
