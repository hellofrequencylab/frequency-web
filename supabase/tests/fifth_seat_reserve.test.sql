-- LIVE-4599. One seat per person, the first link wins and is never one's own, and every change leaves a
-- line in the log. Nothing here survives the rollback.
begin;
select plan(31);

insert into auth.users(id, email, email_confirmed_at) values
  ('00000000-0000-4000-b444-000000045991', 'seat-a@example.test', now()),
  ('00000000-0000-4000-b444-000000045992', 'seat-b@example.test', now()),
  ('00000000-0000-4000-b444-000000045993', 'seat-c@example.test', now());
select set_config('test.fs.a', (select id::text from public.profiles where auth_user_id = '00000000-0000-4000-b444-000000045991'), true);
select set_config('test.fs.b', (select id::text from public.profiles where auth_user_id = '00000000-0000-4000-b444-000000045992'), true);
select set_config('test.fs.c', (select id::text from public.profiles where auth_user_id = '00000000-0000-4000-b444-000000045993'), true);

-- The two writes are not browser RPCs.
select is(has_function_privilege('anon', 'public.fifth_seat_reserve(uuid, uuid)', 'execute'), false, 'a visitor cannot call reserve');
select is(has_function_privilege('authenticated', 'public.fifth_seat_reserve(uuid, uuid)', 'execute'), false, 'a member cannot call reserve from the browser');
select is(has_function_privilege('service_role', 'public.fifth_seat_reserve(uuid, uuid)', 'execute'), true, 'the server can call reserve');
select is(has_function_privilege('anon', 'public.fifth_seat_release(uuid)', 'execute'), false, 'a visitor cannot call release');
select is(has_function_privilege('authenticated', 'public.fifth_seat_release(uuid)', 'execute'), false, 'a member cannot call release from the browser');
select is(has_function_privilege('service_role', 'public.fifth_seat_release(uuid)', 'execute'), true, 'the server can call release');

-- A reserves on B's link.
select is((public.fifth_seat_reserve(current_setting('test.fs.a')::uuid, current_setting('test.fs.b')::uuid) ->> 'created')::boolean, true, 'a first ask makes the seat');
select is((select invited_by from public.fifth_seats where profile_id = current_setting('test.fs.a')::uuid), current_setting('test.fs.b')::uuid, 'the seat stores who invited them');
select isnt((select notify_ok_at from public.fifth_seats where profile_id = current_setting('test.fs.a')::uuid), null, 'reserving records the yes to one email on opening day');

-- Asking again, on a different link, changes nothing.
select is((public.fifth_seat_reserve(current_setting('test.fs.a')::uuid, current_setting('test.fs.c')::uuid) ->> 'created')::boolean, false, 'a second ask makes nothing');
select is((select count(*) from public.fifth_seats where profile_id = current_setting('test.fs.a')::uuid), 1::bigint, 'one seat per person');
select is((select invited_by from public.fifth_seats where profile_id = current_setting('test.fs.a')::uuid), current_setting('test.fs.b')::uuid, 'a later link never replaces the first');
select is((select count(*) from public.fifth_seat_events e join public.fifth_seats s on s.id = e.seat_id where s.profile_id = current_setting('test.fs.a')::uuid), 1::bigint, 'asking twice logs one line');
select throws_ok(
  $q$insert into public.fifth_seats (profile_id) values (current_setting('test.fs.a')::uuid)$q$,
  '23505', null, 'the table itself refuses a second seat for one person');

-- Nobody invites themselves.
select is((public.fifth_seat_reserve(current_setting('test.fs.b')::uuid, current_setting('test.fs.b')::uuid) ->> 'created')::boolean, true, 'reserving on your own link still makes your seat');
select is((select invited_by from public.fifth_seats where profile_id = current_setting('test.fs.b')::uuid), null, 'and it names nobody as your inviter');
select throws_ok(
  $q$update public.fifth_seats set invited_by = profile_id where profile_id = current_setting('test.fs.b')::uuid$q$,
  '23514', null, 'the table refuses a self-invite however it is written');

-- Letting a seat go and coming back.
select is((public.fifth_seat_release(current_setting('test.fs.a')::uuid) ->> 'released')::boolean, true, 'a reserved seat can be let go');
select is((select status from public.fifth_seats where profile_id = current_setting('test.fs.a')::uuid), 'released', 'the row stays, marked released');
select is((public.fifth_seat_release(current_setting('test.fs.a')::uuid) ->> 'released')::boolean, false, 'letting go twice changes nothing');
select is((public.fifth_seat_release(current_setting('test.fs.c')::uuid) ->> 'released')::boolean, false, 'a person with no seat has nothing to let go');
select is((public.fifth_seat_reserve(current_setting('test.fs.a')::uuid, current_setting('test.fs.c')::uuid) ->> 'created')::boolean, true, 'a released seat comes back');
select is((select invited_by from public.fifth_seats where profile_id = current_setting('test.fs.a')::uuid), current_setting('test.fs.b')::uuid, 'and it keeps the inviter it had');
select is(
  (select array_agg(e.kind order by e.created_at) from public.fifth_seat_events e join public.fifth_seats s on s.id = e.seat_id where s.profile_id = current_setting('test.fs.a')::uuid),
  array['reserved', 'released', 'reserved'],
  'every change left one line, and the log sorts them as they happened: reserved, released, reserved');
-- The order of the log. This whole file is one transaction, where the transaction clock stands still, so
-- these three hold only because each line is stamped with the clock read under the seat's row.
select is(
  (select count(distinct e.created_at) from public.fifth_seat_events e join public.fifth_seats s on s.id = e.seat_id where s.profile_id = current_setting('test.fs.a')::uuid),
  3::bigint, 'no two lines of one seat share a time, even inside one transaction');
select is(
  (select max(e.created_at) from public.fifth_seat_events e join public.fifth_seats s on s.id = e.seat_id where s.profile_id = current_setting('test.fs.a')::uuid and e.kind = 'reserved'),
  (select reserved_at from public.fifth_seats where profile_id = current_setting('test.fs.a')::uuid),
  'a reserved line carries the same instant as the seat''s place in line');
select cmp_ok(
  (select reserved_at from public.fifth_seats where profile_id = current_setting('test.fs.a')::uuid), '>',
  (select max(e.created_at) from public.fifth_seat_events e join public.fifth_seats s on s.id = e.seat_id where s.profile_id = current_setting('test.fs.a')::uuid and e.kind = 'released'),
  'a seat that comes back takes a new place in line, after the moment it was let go');
select is(
  (select e.detail ->> 'mode' from public.fifth_seat_events e join public.fifth_seats s on s.id = e.seat_id where s.profile_id = current_setting('test.fs.b')::uuid),
  'new', 'a log line carries closed values only');

-- A status outside the four is refused. An account that is deleted takes its seat with it, a seat takes its
-- lines with it, and an inviter who leaves is forgotten without touching the seat.
select throws_ok(
  $q$update public.fifth_seats set status = 'gold' where profile_id = current_setting('test.fs.b')::uuid$q$,
  '23514', null, 'only the four statuses exist');
select is(
  (select array_agg(conname::text || ':' || confdeltype::text order by conname) from pg_constraint
    where conrelid in ('public.fifth_seats'::regclass, 'public.fifth_seat_events'::regclass) and contype = 'f'),
  array[
    'fifth_seat_events_actor_profile_id_fkey:n',
    'fifth_seat_events_seat_id_fkey:c',
    'fifth_seats_invited_by_fkey:n',
    'fifth_seats_profile_id_fkey:c'
  ],
  'holder and seat deletes cascade; an inviter or actor who leaves is set to nobody');
delete from public.fifth_seats where profile_id = current_setting('test.fs.a')::uuid;
select is(
  (select count(*) from public.fifth_seat_events where actor_profile_id = current_setting('test.fs.a')::uuid),
  0::bigint, 'a seat that goes takes its lines with it');

select * from finish();
rollback;
