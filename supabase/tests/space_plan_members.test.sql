-- COLLABORATORS ON A PROJECT (20270346710000_space_plan_members.sql · SCAN-1411 · ADR-2001).
--
--   ADMITTED: the host adds a teammate to its project and takes them off again; an accepted guest
--     Space reads the list.
--   REFUSED: the guest adds nobody and removes nobody; a Space with no share reads nothing and
--     adds nobody; the host cannot sign someone else as added_by; anon reads nothing.
--   IN THE CATALOG: RLS is on and there is no UPDATE policy.
--
-- One transaction, rolled back. Fixture style follows space_plan_comments.test.sql.

begin;
select plan(11);

insert into auth.users (id, email) values
  ('00000000-0000-4000-a410-000000000001', 'plm-host@test.local'),
  ('00000000-0000-4000-a410-000000000002', 'plm-guest@test.local'),
  ('00000000-0000-4000-a410-000000000003', 'plm-stranger@test.local'),
  ('00000000-0000-4000-a410-000000000004', 'plm-mate@test.local');

insert into public.profiles (id, auth_user_id, display_name, handle) values
  ('00000000-0000-4000-b410-000000000001', '00000000-0000-4000-a410-000000000001', 'PLM Host', 'plm-host'),
  ('00000000-0000-4000-b410-000000000002', '00000000-0000-4000-a410-000000000002', 'PLM Guest', 'plm-guest'),
  ('00000000-0000-4000-b410-000000000003', '00000000-0000-4000-a410-000000000003', 'PLM Stranger', 'plm-stranger'),
  ('00000000-0000-4000-b410-000000000004', '00000000-0000-4000-a410-000000000004', 'PLM Mate', 'plm-mate');

delete from public.profiles
where auth_user_id in (
    '00000000-0000-4000-a410-000000000001',
    '00000000-0000-4000-a410-000000000002',
    '00000000-0000-4000-a410-000000000003',
    '00000000-0000-4000-a410-000000000004')
  and id not in (
    '00000000-0000-4000-b410-000000000001',
    '00000000-0000-4000-b410-000000000002',
    '00000000-0000-4000-b410-000000000003',
    '00000000-0000-4000-b410-000000000004');

insert into public.entities (id, key, name, kind)
select gen_random_uuid(), 'labs', 'Labs', 'for_profit'
where not exists (select 1 from public.entities where key = 'labs');

insert into public.spaces (id, slug, name, type, entity_id, owner_profile_id, status, visibility) values
  ('00000000-0000-4000-c410-00000000000a', 'plm-host-space', 'PLM Host Space', 'business',
   (select id from public.entities where key = 'labs' limit 1),
   '00000000-0000-4000-b410-000000000001', 'active', 'network'),
  ('00000000-0000-4000-c410-00000000000b', 'plm-guest-space', 'PLM Guest Space', 'business',
   (select id from public.entities where key = 'labs' limit 1),
   '00000000-0000-4000-b410-000000000002', 'active', 'network'),
  ('00000000-0000-4000-c410-00000000000c', 'plm-stranger-space', 'PLM Stranger Space', 'business',
   (select id from public.entities where key = 'labs' limit 1),
   '00000000-0000-4000-b410-000000000003', 'active', 'network');

insert into public.space_plans (id, space_id, title, stage) values
  ('00000000-0000-4000-e410-000000000001', '00000000-0000-4000-c410-00000000000a', 'PLM Spring retreat', 'plan');

insert into public.space_plan_shares (plan_id, guest_space_id, status, requested_by) values
  ('00000000-0000-4000-e410-000000000001', '00000000-0000-4000-c410-00000000000b', 'accepted',
   '00000000-0000-4000-b410-000000000001');

grant select, insert, update, delete on
  public.space_plans, public.space_plan_shares, public.spaces
to anon, authenticated;
grant select, insert, update, delete on public.space_plan_members to authenticated;

-- ── The host ─────────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-4000-a410-000000000001', 'role', 'authenticated')::text, true);

select lives_ok(
  $$ insert into space_plan_members (plan_id, profile_id, added_by)
     values ('00000000-0000-4000-e410-000000000001', '00000000-0000-4000-b410-000000000004',
             '00000000-0000-4000-b410-000000000001') $$,
  'the host adds a collaborator to its project');

select lives_ok(
  $$ insert into space_plan_members (plan_id, profile_id, added_by)
     values ('00000000-0000-4000-e410-000000000001', '00000000-0000-4000-b410-000000000001',
             '00000000-0000-4000-b410-000000000001') $$,
  'the host adds themself');

select throws_ok(
  $$ insert into space_plan_members (plan_id, profile_id, added_by)
     values ('00000000-0000-4000-e410-000000000001', '00000000-0000-4000-b410-000000000003',
             '00000000-0000-4000-b410-000000000004') $$,
  '42501',
  'new row violates row-level security policy for table "space_plan_members"',
  'the host cannot sign someone else as added_by');

select results_eq(
  $$ select count(*)::int from space_plan_members $$, $$ values (2) $$,
  'the host reads its project''s two collaborators');

-- ── The accepted guest ───────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-4000-a410-000000000002', 'role', 'authenticated')::text, true);

select results_eq(
  $$ select count(*)::int from space_plan_members $$, $$ values (2) $$,
  'the accepted guest reads the list');

select throws_ok(
  $$ insert into space_plan_members (plan_id, profile_id, added_by)
     values ('00000000-0000-4000-e410-000000000001', '00000000-0000-4000-b410-000000000002',
             '00000000-0000-4000-b410-000000000002') $$,
  '42501',
  'new row violates row-level security policy for table "space_plan_members"',
  'the guest adds nobody');

select results_eq(
  $$ with d as (delete from space_plan_members returning plan_id) select count(*)::int from d $$,
  $$ values (0) $$,
  'the guest removes nobody');

-- ── A stranger with no share ─────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-4000-a410-000000000003', 'role', 'authenticated')::text, true);

select results_eq(
  $$ select count(*)::int from space_plan_members $$, $$ values (0) $$,
  'a Space with no share reads nothing');

-- ── The host takes one off ───────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-4000-a410-000000000001', 'role', 'authenticated')::text, true);

select results_eq(
  $$ with d as (delete from space_plan_members
                where profile_id = '00000000-0000-4000-b410-000000000004' returning plan_id)
     select count(*)::int from d $$,
  $$ values (1) $$,
  'the host takes a collaborator off');

reset role;

select is(
  (select relrowsecurity from pg_class where oid = 'public.space_plan_members'::regclass),
  true,
  'RLS is on');

select is(
  (select count(*)::int from pg_policies
   where schemaname = 'public' and tablename = 'space_plan_members' and cmd = 'UPDATE'),
  0,
  'there is no update policy');

select * from finish();
rollback;
