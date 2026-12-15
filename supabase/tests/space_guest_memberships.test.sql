-- pgTAP behavioral guard for guest memberships (migration 20270350010000, LIVE-3880).
--
-- Pinned: the holding table is closed to anon and authenticated; claim_guest_memberships() takes no arguments, does
-- nothing for an unconfirmed address, turns a proven buyer's guest row into one active space_memberships row, returns
-- the (space, tier) it claimed, is idempotent, and leaves a row unclaimed when the buyer already holds an active
-- membership in that Space.
--
-- Runs via `supabase test db` (see supabase/tests/README.md), NOT under vitest.

begin;
select plan(9);

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-4000-a380-000000000001', 'gm-owner@test.local', now()),
  ('00000000-0000-4000-a380-000000000002', 'gm-buyer@test.local', now()),
  ('00000000-0000-4000-a380-000000000003', 'gm-unproven@test.local', null),
  ('00000000-0000-4000-a380-000000000004', 'gm-already@test.local', now());

delete from public.profiles
where auth_user_id in (
  '00000000-0000-4000-a380-000000000001', '00000000-0000-4000-a380-000000000002',
  '00000000-0000-4000-a380-000000000003', '00000000-0000-4000-a380-000000000004'
);

insert into public.profiles (id, auth_user_id, display_name, handle, is_active) values
  ('00000000-0000-4000-b380-000000000001', '00000000-0000-4000-a380-000000000001', 'GM Owner', 'gm-owner', true),
  ('00000000-0000-4000-b380-000000000002', '00000000-0000-4000-a380-000000000002', 'GM Buyer', 'gm-buyer', true),
  ('00000000-0000-4000-b380-000000000003', '00000000-0000-4000-a380-000000000003', 'GM Unproven', 'gm-unproven', true),
  ('00000000-0000-4000-b380-000000000004', '00000000-0000-4000-a380-000000000004', 'GM Already', 'gm-already', true);

insert into public.spaces (id, slug, name, type, entity_id, owner_profile_id, status, visibility, plan) values
  ('00000000-0000-4000-c380-000000000001', 'gm-space', 'GM Space', 'business',
   (select id from public.entities where key = 'labs' limit 1),
   '00000000-0000-4000-b380-000000000001', 'active', 'network', 'business');

insert into public.space_membership_tiers (id, space_id, name, price_cents) values
  ('00000000-0000-4000-f380-000000000001', '00000000-0000-4000-c380-000000000001', 'GM Tier', 9000);

insert into public.space_memberships (space_id, member_profile_id, tier_id, status) values
  ('00000000-0000-4000-c380-000000000001', '00000000-0000-4000-b380-000000000004',
   '00000000-0000-4000-f380-000000000001', 'active');

insert into public.space_guest_memberships (space_id, tier_id, guest_email, stripe_subscription_id, payment_status) values
  ('00000000-0000-4000-c380-000000000001', '00000000-0000-4000-f380-000000000001', 'gm-buyer@test.local', 'sub_gm_buyer', 'active'),
  ('00000000-0000-4000-c380-000000000001', '00000000-0000-4000-f380-000000000001', 'gm-unproven@test.local', 'sub_gm_unproven', 'active'),
  ('00000000-0000-4000-c380-000000000001', '00000000-0000-4000-f380-000000000001', 'gm-already@test.local', 'sub_gm_already', 'active');

set local role anon;
select throws_ok($$ select count(*) from public.space_guest_memberships $$, '42501', null, 'anon cannot read guest memberships');

set local role authenticated;
select throws_ok($$ select count(*) from public.space_guest_memberships $$, '42501', null, 'a signed-in member cannot read guest memberships');

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-a380-000000000003')::text, true);
select is((select count(*) from public.claim_guest_memberships())::int, 0, 'an unconfirmed address claims nothing');

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-a380-000000000002')::text, true);
select results_eq(
  $$ select space_id, tier_id from public.claim_guest_memberships() $$,
  $$ values ('00000000-0000-4000-c380-000000000001'::uuid, '00000000-0000-4000-f380-000000000001'::uuid) $$,
  'a proven buyer claims their guest membership and is told which tier'
);
select is((select count(*) from public.claim_guest_memberships())::int, 0, 'a second claim is a no-op');

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-a380-000000000004')::text, true);
select is((select count(*) from public.claim_guest_memberships())::int, 0, 'a buyer who already holds an active membership in the Space is not given a second');

reset role;
select is(
  (select count(*) from public.space_memberships
    where member_profile_id = '00000000-0000-4000-b380-000000000002' and status = 'active' and stripe_subscription_id = 'sub_gm_buyer')::int,
  1, 'the claim wrote one active membership carrying the subscription');
select isnt(
  (select claimed_membership_id from public.space_guest_memberships where stripe_subscription_id = 'sub_gm_buyer'),
  null, 'the guest row points at the membership it became');
select is(
  (select claimed_profile_id from public.space_guest_memberships where stripe_subscription_id = 'sub_gm_already'),
  null, 'the row for a buyer who already holds a membership waits unclaimed');

select * from finish();
rollback;
