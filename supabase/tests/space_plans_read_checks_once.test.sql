-- THE PROJECT LIST CHECKS ACCESS ONCE PER READ (20270350050000_space_plans_read_checks_once.sql).
--
-- The read policy on space_plans no longer calls private.can_read_plan_row for each row. This file
-- proves the same people still read the same projects.
--
-- One host Space with an Admin (its owner), an Editor, a Collaborator (the viewer seat) on one
-- project, a teammate who owns a Private project, and an invited seat. A guest Space holds an
-- accepted share of one project and a pending share of another. A stranger, a network staff
-- account and anon complete the set.
--
--   ADMITTED: each seat reads exactly the rows the old rule gave it (the row helper, staff, or an
--     accepted share), compared row for row.
--   REFUSED: a stranger, an invited seat and anon read nothing; a pending share reads nothing.
--   IN THE CATALOG: the policy asks its questions as sub-selects and never calls the row helper.
--
-- One transaction, rolled back. Fixture style follows private_projects_and_triage.test.sql.

begin;
select plan(18);

insert into auth.users (id, email) values
  ('00000000-0000-4000-a550-000000000001', 'rco-admin@test.local'),
  ('00000000-0000-4000-a550-000000000002', 'rco-editor@test.local'),
  ('00000000-0000-4000-a550-000000000003', 'rco-collab@test.local'),
  ('00000000-0000-4000-a550-000000000004', 'rco-owner@test.local'),
  ('00000000-0000-4000-a550-000000000005', 'rco-guest@test.local'),
  ('00000000-0000-4000-a550-000000000006', 'rco-stranger@test.local'),
  ('00000000-0000-4000-a550-000000000007', 'rco-staff@test.local'),
  ('00000000-0000-4000-a550-000000000008', 'rco-pending@test.local');

insert into public.profiles (id, auth_user_id, display_name, handle) values
  ('00000000-0000-4000-b550-000000000001', '00000000-0000-4000-a550-000000000001', 'RCO Admin', 'rco-admin'),
  ('00000000-0000-4000-b550-000000000002', '00000000-0000-4000-a550-000000000002', 'RCO Editor', 'rco-editor'),
  ('00000000-0000-4000-b550-000000000003', '00000000-0000-4000-a550-000000000003', 'RCO Collab', 'rco-collab'),
  ('00000000-0000-4000-b550-000000000004', '00000000-0000-4000-a550-000000000004', 'RCO Owner', 'rco-owner'),
  ('00000000-0000-4000-b550-000000000005', '00000000-0000-4000-a550-000000000005', 'RCO Guest', 'rco-guest'),
  ('00000000-0000-4000-b550-000000000006', '00000000-0000-4000-a550-000000000006', 'RCO Stranger', 'rco-stranger'),
  ('00000000-0000-4000-b550-000000000007', '00000000-0000-4000-a550-000000000007', 'RCO Staff', 'rco-staff'),
  ('00000000-0000-4000-b550-000000000008', '00000000-0000-4000-a550-000000000008', 'RCO Pending', 'rco-pending');

-- trg_on_auth_user_created auto-provisions a profile per auth.users row; keep only the fixed ids.
delete from public.profiles
where auth_user_id::text like '00000000-0000-4000-a550-%'
  and id::text not like '00000000-0000-4000-b550-%';

update public.profiles set web_role = 'admin' where id = '00000000-0000-4000-b550-000000000007';

insert into public.entities (id, key, name, kind)
select gen_random_uuid(), 'labs', 'Labs', 'for_profit'
where not exists (select 1 from public.entities where key = 'labs');

insert into public.spaces (id, slug, name, type, entity_id, owner_profile_id, status, visibility) values
  ('00000000-0000-4000-c550-00000000000a', 'rco-host-space', 'RCO Host Space', 'business',
   (select id from public.entities where key = 'labs' limit 1),
   '00000000-0000-4000-b550-000000000001', 'active', 'network'),
  ('00000000-0000-4000-c550-00000000000b', 'rco-guest-space', 'RCO Guest Space', 'business',
   (select id from public.entities where key = 'labs' limit 1),
   '00000000-0000-4000-b550-000000000005', 'active', 'network');

insert into public.space_members (space_id, profile_id, role, status) values
  ('00000000-0000-4000-c550-00000000000a', '00000000-0000-4000-b550-000000000002', 'editor', 'active'),
  ('00000000-0000-4000-c550-00000000000a', '00000000-0000-4000-b550-000000000003', 'viewer', 'active'),
  ('00000000-0000-4000-c550-00000000000a', '00000000-0000-4000-b550-000000000004', 'editor', 'active'),
  ('00000000-0000-4000-c550-00000000000a', '00000000-0000-4000-b550-000000000008', 'editor', 'invited');

insert into public.space_plans (id, space_id, title, stage, visibility, owner_profile_id) values
  ('00000000-0000-4000-e550-000000000001', '00000000-0000-4000-c550-00000000000a', 'RCO Team', 'plan',
   'team', '00000000-0000-4000-b550-000000000004'),
  ('00000000-0000-4000-e550-000000000002', '00000000-0000-4000-c550-00000000000a', 'RCO Private', 'plan',
   'private', '00000000-0000-4000-b550-000000000004'),
  ('00000000-0000-4000-e550-000000000003', '00000000-0000-4000-c550-00000000000a', 'RCO Private with Collab', 'plan',
   'private', '00000000-0000-4000-b550-000000000004'),
  ('00000000-0000-4000-e550-000000000004', '00000000-0000-4000-c550-00000000000a', 'RCO Shared', 'plan',
   'private', '00000000-0000-4000-b550-000000000004'),
  ('00000000-0000-4000-e550-000000000005', '00000000-0000-4000-c550-00000000000a', 'RCO Share pending', 'plan',
   'private', '00000000-0000-4000-b550-000000000004');

insert into public.space_plan_members (plan_id, profile_id, added_by) values
  ('00000000-0000-4000-e550-000000000003', '00000000-0000-4000-b550-000000000003',
   '00000000-0000-4000-b550-000000000004');

insert into public.space_plan_shares (plan_id, guest_space_id, status, requested_by) values
  ('00000000-0000-4000-e550-000000000004', '00000000-0000-4000-c550-00000000000b', 'accepted',
   '00000000-0000-4000-b550-000000000004'),
  ('00000000-0000-4000-e550-000000000005', '00000000-0000-4000-c550-00000000000b', 'pending',
   '00000000-0000-4000-b550-000000000004');

-- What each seat reads through the policy lands here, so it can be compared with the old rule
-- from outside row-level security.
create temp table rco_seen (seat text not null, plan_id uuid not null) on commit drop;
grant select on public.space_plans to authenticated, anon;

create function pg_temp.rco_look(p_seat text, p_sub text) returns void language plpgsql as $$
declare
  seen uuid[];
begin
  if p_sub is null then
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    set local role anon;
  else
    perform set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated')::text, true);
    set local role authenticated;
  end if;
  select coalesce(array_agg(id), '{}'::uuid[]) into seen
  from public.space_plans where space_id = '00000000-0000-4000-c550-00000000000a';
  reset role;
  insert into rco_seen (seat, plan_id) select p_seat, unnest(seen);
end $$;

-- The old rule, asked row by row from outside row-level security with the seat's claims set.
create function pg_temp.rco_old_rule(p_sub text) returns setof uuid language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated')::text, true);
  return query
    select p.id from public.space_plans p
    where p.space_id = '00000000-0000-4000-c550-00000000000a'
      and (private.can_read_plan_row(p.space_id, p.id, p.visibility, p.owner_profile_id)
           or private.get_my_web_role() in ('admin', 'janitor')
           or private.plan_is_shared_with_me(p.id));
end $$;

select pg_temp.rco_look('admin',    '00000000-0000-4000-a550-000000000001');
select pg_temp.rco_look('editor',   '00000000-0000-4000-a550-000000000002');
select pg_temp.rco_look('collab',   '00000000-0000-4000-a550-000000000003');
select pg_temp.rco_look('owner',    '00000000-0000-4000-a550-000000000004');
select pg_temp.rco_look('guest',    '00000000-0000-4000-a550-000000000005');
select pg_temp.rco_look('stranger', '00000000-0000-4000-a550-000000000006');
select pg_temp.rco_look('staff',    '00000000-0000-4000-a550-000000000007');
select pg_temp.rco_look('pending',  '00000000-0000-4000-a550-000000000008');
select pg_temp.rco_look('anon',     null);

-- ── What each seat reads, in plain counts ────────────────────────────────────────────────────────
select results_eq($$ select count(*)::int from rco_seen where seat = 'admin' $$, $$ values (5) $$,
  'the Admin reads every project, Private ones included');
select results_eq($$ select p.title from rco_seen s join public.space_plans p on p.id = s.plan_id where s.seat = 'editor' $$,
  $$ values ('RCO Team'::text) $$, 'the Editor reads only the Team project');
select results_eq(
  $$ select p.title from rco_seen s join public.space_plans p on p.id = s.plan_id where s.seat = 'collab' $$,
  $$ values ('RCO Private with Collab'::text) $$, 'the Collaborator reads only the project they are on');
select results_eq($$ select count(*)::int from rco_seen where seat = 'owner' $$, $$ values (5) $$,
  'a project''s owner reads the Team project and every Private one they own');
select results_eq(
  $$ select p.title from rco_seen s join public.space_plans p on p.id = s.plan_id where s.seat = 'guest' $$,
  $$ values ('RCO Shared'::text) $$, 'a co-host Space reads the accepted share and not the pending one');
select results_eq($$ select count(*)::int from rco_seen where seat = 'stranger' $$, $$ values (0) $$,
  'a stranger reads no project');
select results_eq($$ select count(*)::int from rco_seen where seat = 'staff' $$, $$ values (5) $$,
  'network staff read every project');
select results_eq($$ select count(*)::int from rco_seen where seat = 'pending' $$, $$ values (0) $$,
  'an invited seat reads no project');
select results_eq($$ select count(*)::int from rco_seen where seat = 'anon' $$, $$ values (0) $$,
  'anon reads no project');

-- ── Row for row against the old rule ─────────────────────────────────────────────────────────────
select set_eq($$ select plan_id from rco_seen where seat = 'admin' $$,
  $$ select pg_temp.rco_old_rule('00000000-0000-4000-a550-000000000001') $$, 'Admin: same rows as the row helper');
select set_eq($$ select plan_id from rco_seen where seat = 'editor' $$,
  $$ select pg_temp.rco_old_rule('00000000-0000-4000-a550-000000000002') $$, 'Editor: same rows as the row helper');
select set_eq($$ select plan_id from rco_seen where seat = 'collab' $$,
  $$ select pg_temp.rco_old_rule('00000000-0000-4000-a550-000000000003') $$, 'Collaborator: same rows as the row helper');
select set_eq($$ select plan_id from rco_seen where seat = 'owner' $$,
  $$ select pg_temp.rco_old_rule('00000000-0000-4000-a550-000000000004') $$, 'project owner: same rows as the row helper');
select set_eq($$ select plan_id from rco_seen where seat = 'guest' $$,
  $$ select pg_temp.rco_old_rule('00000000-0000-4000-a550-000000000005') $$, 'co-host Space: same rows as the old rule');
select set_eq($$ select plan_id from rco_seen where seat = 'staff' $$,
  $$ select pg_temp.rco_old_rule('00000000-0000-4000-a550-000000000007') $$, 'network staff: same rows as the old rule');
select set_eq($$ select plan_id from rco_seen where seat = 'pending' $$,
  $$ select pg_temp.rco_old_rule('00000000-0000-4000-a550-000000000008') $$, 'invited seat: same rows as the old rule');

-- ── In the catalog ───────────────────────────────────────────────────────────────────────────────
select ok(
  (select qual !~ 'can_read_plan_row' and qual !~ 'plan_is_shared_with_me'
   from pg_policies where schemaname = 'public' and tablename = 'space_plans' and policyname = 'space_plans_space_read'),
  'the read policy calls no helper with a row''s columns');
select ok(
  (select qual ~ 'my_space_ids' and qual ~ 'my_plan_seat_ids' and qual ~ 'my_shared_plan_ids'
   from pg_policies where schemaname = 'public' and tablename = 'space_plans' and policyname = 'space_plans_space_read'),
  'the read policy asks which Spaces and projects are yours once');

select * from finish();
rollback;
