-- pgTAP behavioural guard for LIVE-2571: comp tickets and ticket transfers.
--
-- A comp is a succeeded zero-amount ticket that takes a seat and counts against the tier; a paid row
-- still cannot be zero; a comp cannot oversell a tier; a transfer keeps the payer and moves the seat;
-- an attended ticket cannot move; releasing a comp gives the seat and the quantity back; none of the
-- three functions is callable by a browser role.
--
-- Runs via `supabase test db` (see supabase/tests/README.md), NOT under vitest.

begin;
select plan(15);

insert into auth.users (id, email) values
  ('00000000-0000-4000-a569-000000000001', 'live2569-buyer@test.local'),
  ('00000000-0000-4000-a569-000000000002', 'live2569-host@test.local'),
  ('00000000-0000-4000-a569-000000000003', 'live2569-friend@test.local');

insert into public.profiles (id, auth_user_id, display_name, handle) values
  ('00000000-0000-4000-b569-000000000001', '00000000-0000-4000-a569-000000000001', 'L2569 Buyer',  'l2569-buyer'),
  ('00000000-0000-4000-b569-000000000002', '00000000-0000-4000-a569-000000000002', 'L2569 Host',   'l2569-host'),
  ('00000000-0000-4000-b569-000000000003', '00000000-0000-4000-a569-000000000003', 'L2569 Friend', 'l2569-friend');

delete from public.profiles
where auth_user_id in ('00000000-0000-4000-a569-000000000001', '00000000-0000-4000-a569-000000000002',
                       '00000000-0000-4000-a569-000000000003')
  and id not in ('00000000-0000-4000-b569-000000000001', '00000000-0000-4000-b569-000000000002',
                 '00000000-0000-4000-b569-000000000003');

insert into public.events (id, title, slug, scope_type, scope_id, visibility, status, starts_at, ends_at,
                           join_mode, is_cancelled, capacity, time_zone, host_id, rsvp_requires_approval, price_cents)
values
  ('00000000-0000-4000-e569-000000000001', 'L2569 night', 'l2569-night', 'public',
   '00000000-0000-4000-e569-0000000000aa', 'public', 'published',
   now() + interval '30 days', now() + interval '30 days 2 hours', 'auto', false, null,
   'UTC', '00000000-0000-4000-b569-000000000002', false, 4400);

insert into public.event_ticket_types (id, event_id, name, quantity, sold)
values ('00000000-0000-4000-f569-000000000001', '00000000-0000-4000-e569-000000000001', 'General', 2, 0);

select throws_ok(
  $$insert into public.event_tickets (event_id, buyer_profile_id, qty, amount_cents, status)
    values ('00000000-0000-4000-e569-000000000001', '00000000-0000-4000-b569-000000000001', 1, 0, 'pending')$$,
  '23514', null, 'a paid ticket still cannot be zero');

select is(
  (public.comp_ticket_atomic('00000000-0000-4000-e569-000000000001', '00000000-0000-4000-f569-000000000001',
                             'LIVE2569-buyer@test.local', 1, '00000000-0000-4000-b569-000000000002')) ->> 'ok',
  'true', 'a host can comp a member a ticket');

select is(
  (select count(*)::int from public.event_tickets
    where event_id = '00000000-0000-4000-e569-000000000001' and comped_at is not null
      and amount_cents = 0 and status = 'succeeded'
      and buyer_profile_id = '00000000-0000-4000-b569-000000000001'),
  1, 'the comp is a succeeded zero-amount ticket on the member');

select is(
  (select sold from public.event_ticket_types where id = '00000000-0000-4000-f569-000000000001'),
  1, 'the comp counts against the tier');

select is(
  (select count(*)::int from public.event_rsvps
    where event_id = '00000000-0000-4000-e569-000000000001'
      and profile_id = '00000000-0000-4000-b569-000000000001' and status = 'going'
      and from_ticket_id is not null),
  1, 'the comp mints a going seat');

select is(
  (public.comp_ticket_atomic('00000000-0000-4000-e569-000000000001', '00000000-0000-4000-f569-000000000001',
                             'walkin@test.local', 2, null)) ->> 'reason',
  'sold_out', 'a comp cannot oversell the tier');

-- A paid ticket for the buyer, then moved to a friend.
insert into public.event_tickets (id, event_id, buyer_profile_id, ticket_type_id, qty, amount_cents, status, succeeded_at)
values ('00000000-0000-4000-c569-000000000001', '00000000-0000-4000-e569-000000000001',
        '00000000-0000-4000-b569-000000000001', null, 1, 4400, 'succeeded', now());
select public.record_ticket_seat('00000000-0000-4000-c569-000000000001');

select is(
  (public.transfer_ticket_atomic('00000000-0000-4000-c569-000000000001', '00000000-0000-4000-e569-000000000001',
                                 'live2569-friend@test.local', '00000000-0000-4000-b569-000000000002')) ->> 'ok',
  'true', 'a host can transfer a paid ticket');

select is(
  (select paid_by_profile_id from public.event_tickets where id = '00000000-0000-4000-c569-000000000001'),
  '00000000-0000-4000-b569-000000000001'::uuid, 'the transfer keeps who paid');

select is(
  (select buyer_profile_id from public.event_tickets where id = '00000000-0000-4000-c569-000000000001'),
  '00000000-0000-4000-b569-000000000003'::uuid, 'the transfer moves who holds it');

select is(
  (select count(*)::int from public.event_rsvps
    where from_ticket_id = '00000000-0000-4000-c569-000000000001'
      and profile_id = '00000000-0000-4000-b569-000000000003'),
  1, 'the seat moves with the ticket');

-- A second transfer to a guest address keeps the ORIGINAL payer.
select public.transfer_ticket_atomic('00000000-0000-4000-c569-000000000001', '00000000-0000-4000-e569-000000000001',
                                     'someone-new@test.local', null);
select is(
  (select paid_by_profile_id from public.event_tickets where id = '00000000-0000-4000-c569-000000000001'),
  '00000000-0000-4000-b569-000000000001'::uuid, 'a second transfer still keeps the first payer');

update public.event_tickets set attended_at = now() where id = '00000000-0000-4000-c569-000000000001';
select is(
  (public.transfer_ticket_atomic('00000000-0000-4000-c569-000000000001', '00000000-0000-4000-e569-000000000001',
                                 'live2569-buyer@test.local', null)) ->> 'reason',
  'attended', 'an attended ticket cannot move');

-- The release runs in its own statement: a subquery in the same statement as the call reads the
-- snapshot taken before the function's writes.
select ok(
  public.release_comp_ticket(
    (select id from public.event_tickets where event_id = '00000000-0000-4000-e569-000000000001' and comped_at is not null),
    '00000000-0000-4000-e569-000000000001'),
  'a comp can be taken back');

select ok(
  (select sold from public.event_ticket_types where id = '00000000-0000-4000-f569-000000000001') = 0
  and not exists (select 1 from public.event_rsvps
                   where event_id = '00000000-0000-4000-e569-000000000001'
                     and profile_id = '00000000-0000-4000-b569-000000000001'),
  'releasing a comp gives back the quantity and the seat');

select ok(
  not has_function_privilege('authenticated', 'public.comp_ticket_atomic(uuid, uuid, text, integer, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.transfer_ticket_atomic(uuid, uuid, text, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.release_comp_ticket(uuid, uuid)', 'execute'),
  'no browser role can call the three functions');

select * from finish();
rollback;
