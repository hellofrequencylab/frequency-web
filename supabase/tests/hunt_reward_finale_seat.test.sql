-- pgTAP guard for migration 20270346660000_hunt_reward_finale_seat.sql (FH-031U).
-- A Hunt whose edition names a finale Event: hunt_reward_grant gives a completion reward only to a
-- finished player the host Event admits, and answers not_admitted (writing nothing) to everyone else.
-- A reward earned by named stops is untouched. One session, sequential.
begin;
select plan(14);

insert into public.profiles (id, display_name, handle) values
  ('00000000-0000-4000-a131-000000000001', 'FH031U Going', 'fh031u-going'),
  ('00000000-0000-4000-a131-000000000002', 'FH031U None', 'fh031u-none'),
  ('00000000-0000-4000-a131-000000000003', 'FH031U Pending', 'fh031u-pending'),
  ('00000000-0000-4000-a131-000000000004', 'FH031U Waitlist', 'fh031u-wait'),
  ('00000000-0000-4000-a131-000000000005', 'FH031U Ticket', 'fh031u-ticket'),
  ('00000000-0000-4000-a131-000000000006', 'FH031U Refunded', 'fh031u-refund'),
  ('00000000-0000-4000-a131-000000000007', 'FH031U Host', 'fh031u-host');

insert into public.events (id, title, slug, scope_type, scope_id, visibility, status, starts_at, ends_at,
                           join_mode, is_cancelled, capacity, time_zone, host_id, rsvp_requires_approval, price_cents)
values
  ('00000000-0000-4000-a131-0000000000e1', 'FH031U finale', 'fh031u-finale', 'public',
   '00000000-0000-4000-a131-0000000000aa', 'public', 'published',
   now() + interval '30 days', now() + interval '30 days 2 hours', 'auto', false, null,
   'UTC', '00000000-0000-4000-a131-000000000007', false, 4400),
  ('00000000-0000-4000-a131-0000000000e2', 'FH031U other night', 'fh031u-other', 'public',
   '00000000-0000-4000-a131-0000000000aa', 'public', 'published',
   now() + interval '30 days', now() + interval '30 days 2 hours', 'auto', false, null,
   'UTC', '00000000-0000-4000-a131-000000000007', false, 4400);

insert into public.hunts (id, slug, owner_profile_id) values
  ('00000000-0000-4000-a131-0000000000a1', 'fh031u-rally', '00000000-0000-4000-a131-000000000007');
insert into public.hunt_versions (id, hunt_id, version_no, status, content_hash, published_at, policy) values
  ('00000000-0000-4000-a131-0000000000b1', '00000000-0000-4000-a131-0000000000a1', 1, 'published', 'hash-fh031u', now(),
   '{"finale":{"event_id":"00000000-0000-4000-a131-0000000000e1"}}'::jsonb);
update public.hunts set status = 'live', current_version_id = '00000000-0000-4000-a131-0000000000b1'
 where id = '00000000-0000-4000-a131-0000000000a1';
insert into public.hunt_missions (version_id, hunt_id, mission_key, title) values
  ('00000000-0000-4000-a131-0000000000b1', '00000000-0000-4000-a131-0000000000a1', 'm1', 'One');
insert into public.hunt_runs (id, hunt_id, version_id, subject_profile_id, state, completed_at) values
  ('00000000-0000-4000-a131-0000000000d1', '00000000-0000-4000-a131-0000000000a1', '00000000-0000-4000-a131-0000000000b1', '00000000-0000-4000-a131-000000000001', 'completed', now()),
  ('00000000-0000-4000-a131-0000000000d2', '00000000-0000-4000-a131-0000000000a1', '00000000-0000-4000-a131-0000000000b1', '00000000-0000-4000-a131-000000000002', 'completed', now()),
  ('00000000-0000-4000-a131-0000000000d3', '00000000-0000-4000-a131-0000000000a1', '00000000-0000-4000-a131-0000000000b1', '00000000-0000-4000-a131-000000000003', 'completed', now()),
  ('00000000-0000-4000-a131-0000000000d4', '00000000-0000-4000-a131-0000000000a1', '00000000-0000-4000-a131-0000000000b1', '00000000-0000-4000-a131-000000000004', 'completed', now()),
  ('00000000-0000-4000-a131-0000000000d5', '00000000-0000-4000-a131-0000000000a1', '00000000-0000-4000-a131-0000000000b1', '00000000-0000-4000-a131-000000000005', 'completed', now()),
  ('00000000-0000-4000-a131-0000000000d6', '00000000-0000-4000-a131-0000000000a1', '00000000-0000-4000-a131-0000000000b1', '00000000-0000-4000-a131-000000000006', 'completed', now());
-- One completion reward (no stops named) and one reward earned by a named stop.
insert into public.hunt_rewards (id, hunt_id, version_id, reward_key, title, stock) values
  ('00000000-0000-4000-a131-0000000000f1', '00000000-0000-4000-a131-0000000000a1', '00000000-0000-4000-a131-0000000000b1', 'finisher', 'Finisher', 3);
insert into public.hunt_rewards (id, hunt_id, version_id, reward_key, title, stock, eligibility) values
  ('00000000-0000-4000-a131-0000000000f2', '00000000-0000-4000-a131-0000000000a1', '00000000-0000-4000-a131-0000000000b1', 'stop-one', 'Stop one', null, '{"missions":["m1"]}');
insert into public.hunt_claims (id, hunt_id, run_id, version_id, mission_key, actor_profile_id, evidence_id, state) values
  ('00000000-0000-4000-a131-0000000000ac', '00000000-0000-4000-a131-0000000000a1', '00000000-0000-4000-a131-0000000000d2',
   '00000000-0000-4000-a131-0000000000b1', 'm1', '00000000-0000-4000-a131-000000000002', 'ev-fh031u-1', 'accepted');
insert into public.hunt_progress (run_id, mission_key, hunt_id, version_id, credited_claim_id) values
  ('00000000-0000-4000-a131-0000000000d2', 'm1', '00000000-0000-4000-a131-0000000000a1', '00000000-0000-4000-a131-0000000000b1', '00000000-0000-4000-a131-0000000000ac');

-- Seats. Going and approved; a request the host has not answered; a waitlist place; a seat at ANOTHER
-- Event for the player with none here; a paid ticket; a refunded ticket.
insert into public.event_rsvps (event_id, profile_id, status, approval_status) values
  ('00000000-0000-4000-a131-0000000000e1', '00000000-0000-4000-a131-000000000001', 'going', 'approved'),
  ('00000000-0000-4000-a131-0000000000e1', '00000000-0000-4000-a131-000000000003', 'going', 'pending'),
  ('00000000-0000-4000-a131-0000000000e1', '00000000-0000-4000-a131-000000000004', 'waitlist', 'none'),
  ('00000000-0000-4000-a131-0000000000e2', '00000000-0000-4000-a131-000000000002', 'going', 'none');
insert into public.event_tickets (id, event_id, buyer_profile_id, ticket_type_id, qty, amount_cents, status, succeeded_at, refunded_at) values
  ('00000000-0000-4000-a131-0000000000c5', '00000000-0000-4000-a131-0000000000e1', '00000000-0000-4000-a131-000000000005', null, 1, 4400, 'succeeded', now(), null),
  ('00000000-0000-4000-a131-0000000000c6', '00000000-0000-4000-a131-0000000000e1', '00000000-0000-4000-a131-000000000006', null, 1, 4400, 'refunded', now(), now());

select is(
  (public.hunt_reward_grant('00000000-0000-4000-a131-000000000002', '00000000-0000-4000-a131-0000000000d2', 'finisher', 'key-fh031u-01', 'hash-fh031u-request-01'))->>'result',
  'not_admitted', 'a finished player with no seat at the finale Event is not_admitted, even with a seat at another Event');
select is(
  (public.hunt_reward_grant('00000000-0000-4000-a131-000000000003', '00000000-0000-4000-a131-0000000000d3', 'finisher', 'key-fh031u-02', 'hash-fh031u-request-02'))->>'result',
  'not_admitted', 'a request the host has not answered is not a seat');
select is(
  (public.hunt_reward_grant('00000000-0000-4000-a131-000000000004', '00000000-0000-4000-a131-0000000000d4', 'finisher', 'key-fh031u-03', 'hash-fh031u-request-03'))->>'result',
  'not_admitted', 'a waitlist place is not a seat');
select is(
  (public.hunt_reward_grant('00000000-0000-4000-a131-000000000006', '00000000-0000-4000-a131-0000000000d6', 'finisher', 'key-fh031u-04', 'hash-fh031u-request-04'))->>'result',
  'not_admitted', 'a refunded ticket is not a seat');
select is((select count(*)::int from public.hunt_reward_grants where hunt_id = '00000000-0000-4000-a131-0000000000a1'), 0,
  'a refusal writes no grant');
select is((select granted_count from public.hunt_rewards where id = '00000000-0000-4000-a131-0000000000f1'), 0,
  'and takes no unit of stock');
select is((select count(*)::int from public.hunt_command_keys where idempotency_key like 'key-fh031u-%'), 0,
  'and stores no command key, so a player who gets a seat later can ask again');

select is(
  (public.hunt_reward_grant('00000000-0000-4000-a131-000000000001', '00000000-0000-4000-a131-0000000000d1', 'finisher', 'key-fh031u-05', 'hash-fh031u-request-05'))->>'result',
  'granted', 'a going RSVP the host has approved is a seat');
select is(
  (public.hunt_reward_grant('00000000-0000-4000-a131-000000000005', '00000000-0000-4000-a131-0000000000d5', 'finisher', 'key-fh031u-06', 'hash-fh031u-request-06'))->>'result',
  'granted', 'a succeeded ticket that was not refunded is a seat');

-- A reward earned by a named stop is not a completion reward: no seat is asked for.
select is(
  (public.hunt_reward_grant('00000000-0000-4000-a131-000000000002', '00000000-0000-4000-a131-0000000000d2', 'stop-one', 'key-fh031u-07', 'hash-fh031u-request-07'))->>'result',
  'granted', 'a reward for a named stop does not need a seat');

-- The player with no seat gets one, then asks again and is granted.
insert into public.event_rsvps (event_id, profile_id, status, approval_status) values
  ('00000000-0000-4000-a131-0000000000e1', '00000000-0000-4000-a131-000000000002', 'going', 'none');
select is(
  (public.hunt_reward_grant('00000000-0000-4000-a131-000000000002', '00000000-0000-4000-a131-0000000000d2', 'finisher', 'key-fh031u-01', 'hash-fh031u-request-01'))->>'result',
  'granted', 'the same request succeeds once the Event admits the player');

-- A cancelled Event has no finale: nobody new is granted, seat or not.
update public.event_rsvps set approval_status = 'approved'
 where event_id = '00000000-0000-4000-a131-0000000000e1' and profile_id = '00000000-0000-4000-a131-000000000003';
update public.events set is_cancelled = true where id = '00000000-0000-4000-a131-0000000000e1';
select is(
  (public.hunt_reward_grant('00000000-0000-4000-a131-000000000003', '00000000-0000-4000-a131-0000000000d3', 'finisher', 'key-fh031u-08', 'hash-fh031u-request-08'))->>'result',
  'not_admitted', 'a cancelled Event admits nobody');
select is((select granted_count from public.hunt_rewards where id = '00000000-0000-4000-a131-0000000000f1'), 3,
  'three units went to the three admitted players');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'hunt_reward_grant'
      and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))),
  0, 'no browser role can execute the reward grant');

select * from finish();
rollback;
