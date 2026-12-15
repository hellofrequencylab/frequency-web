-- PRIVATE PROJECTS AND TRIAGE (20270350030000_private_projects_and_triage.sql).
--
-- One Space with an Admin (its owner), an Editor, a Collaborator (the viewer seat) and a fourth
-- teammate who owns a Private project none of the other three owns.
--
--   ADMITTED: the Admin reads everything, Private included. The Editor reads the Team's projects
--     and, once added, the Private one. The Collaborator reads only what they are on, adds a
--     to-do there, ticks and hands over their own, and comments there. An Editor makes a Private project of their own.
--   REFUSED: off the Private project, the Editor reads none of it (project, to-do, comment,
--     calendar entry) and writes none of it (edit, to-do, comment, collaborator). The Collaborator
--     never edits a project, ticks someone else's to-do, or adds one outside their projects. Nobody makes a Private project they could not read.
--   IN THE CATALOG: visibility takes only team or private; accepted_at exists.
--
-- One transaction, rolled back. Fixture style follows space_plan_members.test.sql.

begin;
select plan(34);

insert into auth.users (id, email) values
  ('00000000-0000-4000-a530-000000000001', 'ppt-admin@test.local'),
  ('00000000-0000-4000-a530-000000000002', 'ppt-editor@test.local'),
  ('00000000-0000-4000-a530-000000000003', 'ppt-collab@test.local'),
  ('00000000-0000-4000-a530-000000000004', 'ppt-owner@test.local');

insert into public.profiles (id, auth_user_id, display_name, handle) values
  ('00000000-0000-4000-b530-000000000001', '00000000-0000-4000-a530-000000000001', 'PPT Admin', 'ppt-admin'),
  ('00000000-0000-4000-b530-000000000002', '00000000-0000-4000-a530-000000000002', 'PPT Editor', 'ppt-editor'),
  ('00000000-0000-4000-b530-000000000003', '00000000-0000-4000-a530-000000000003', 'PPT Collab', 'ppt-collab'),
  ('00000000-0000-4000-b530-000000000004', '00000000-0000-4000-a530-000000000004', 'PPT Owner', 'ppt-owner');

-- trg_on_auth_user_created auto-provisions a profile per auth.users row; keep only the fixed ids.
delete from public.profiles
where auth_user_id in (
    '00000000-0000-4000-a530-000000000001',
    '00000000-0000-4000-a530-000000000002',
    '00000000-0000-4000-a530-000000000003',
    '00000000-0000-4000-a530-000000000004')
  and id not in (
    '00000000-0000-4000-b530-000000000001',
    '00000000-0000-4000-b530-000000000002',
    '00000000-0000-4000-b530-000000000003',
    '00000000-0000-4000-b530-000000000004');

insert into public.entities (id, key, name, kind)
select gen_random_uuid(), 'labs', 'Labs', 'for_profit'
where not exists (select 1 from public.entities where key = 'labs');

insert into public.spaces (id, slug, name, type, entity_id, owner_profile_id, status, visibility) values
  ('00000000-0000-4000-c530-00000000000a', 'ppt-space', 'PPT Space', 'business',
   (select id from public.entities where key = 'labs' limit 1),
   '00000000-0000-4000-b530-000000000001', 'active', 'network');

insert into public.space_members (space_id, profile_id, role, status) values
  ('00000000-0000-4000-c530-00000000000a', '00000000-0000-4000-b530-000000000002', 'editor', 'active'),
  ('00000000-0000-4000-c530-00000000000a', '00000000-0000-4000-b530-000000000003', 'viewer', 'active'),
  ('00000000-0000-4000-c530-00000000000a', '00000000-0000-4000-b530-000000000004', 'editor', 'active');

insert into public.space_plans (id, space_id, title, stage, visibility, owner_profile_id) values
  ('00000000-0000-4000-e530-000000000001', '00000000-0000-4000-c530-00000000000a', 'PPT Team project', 'plan',
   'team', '00000000-0000-4000-b530-000000000004'),
  ('00000000-0000-4000-e530-000000000002', '00000000-0000-4000-c530-00000000000a', 'PPT Private project', 'plan',
   'private', '00000000-0000-4000-b530-000000000004');

insert into public.crm_tasks (id, space_id, plan_id, title, assignee_profile_id) values
  ('00000000-0000-4000-f530-000000000001', '00000000-0000-4000-c530-00000000000a',
   '00000000-0000-4000-e530-000000000001', 'Team to-do', null),
  ('00000000-0000-4000-f530-000000000002', '00000000-0000-4000-c530-00000000000a',
   '00000000-0000-4000-e530-000000000002', 'Private to-do', null),
  ('00000000-0000-4000-f530-000000000003', '00000000-0000-4000-c530-00000000000a',
   null, 'Loose to-do for the Collaborator', '00000000-0000-4000-b530-000000000003'),
  ('00000000-0000-4000-f530-000000000004', '00000000-0000-4000-c530-00000000000a',
   null, 'Loose to-do for nobody', null);

insert into public.space_calendar_entries
  (id, space_id, kind, title, all_day, starts_at, ends_at, time_zone, blocks_time, visibility, created_by, plan_id)
values
  ('00000000-0000-4000-9530-000000000001', '00000000-0000-4000-c530-00000000000a', 'meeting',
   'Private kickoff', false, '2026-12-20T18:00:00Z', '2026-12-20T19:00:00Z', 'America/Los_Angeles',
   false, 'team', '00000000-0000-4000-b530-000000000004', '00000000-0000-4000-e530-000000000002');

insert into public.space_plan_comments (id, plan_id, task_id, space_id, author_profile_id, body) values
  ('00000000-0000-4000-d530-000000000001', '00000000-0000-4000-e530-000000000002', null,
   '00000000-0000-4000-c530-00000000000a', '00000000-0000-4000-b530-000000000004', 'Keep this quiet.');

grant select, insert, update, delete on
  public.space_plans, public.crm_tasks, public.spaces, public.space_members,
  public.space_calendar_entries
to authenticated;
grant select, insert, update, delete on public.space_plan_comments, public.space_plan_members to authenticated;

-- ── The Admin (owns the Space, owns neither project) ─────────────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-4000-a530-000000000001', 'role', 'authenticated')::text, true);

select results_eq(
  $$ select count(*)::int from space_plans where space_id = '00000000-0000-4000-c530-00000000000a' $$,
  $$ values (2) $$, 'the Admin reads the Team project and the Private one');

select results_eq(
  $$ select count(*)::int from crm_tasks where space_id = '00000000-0000-4000-c530-00000000000a' $$,
  $$ values (4) $$, 'the Admin reads every to-do');

select results_eq(
  $$ select count(*)::int from space_calendar_entries where space_id = '00000000-0000-4000-c530-00000000000a' $$,
  $$ values (1) $$, 'the Admin reads the Private project''s calendar entry');

-- ── The Editor, not on the Private project ───────────────────────────────────────────────────────
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-4000-a530-000000000002', 'role', 'authenticated')::text, true);

select results_eq(
  $$ select title from space_plans where space_id = '00000000-0000-4000-c530-00000000000a' $$,
  $$ values ('PPT Team project'::text) $$, 'the Editor reads only the Team project');

select results_eq(
  $$ select count(*)::int from crm_tasks where space_id = '00000000-0000-4000-c530-00000000000a' $$,
  $$ values (3) $$, 'the Editor reads every to-do but the Private project''s');

select results_eq(
  $$ select count(*)::int from space_calendar_entries where space_id = '00000000-0000-4000-c530-00000000000a' $$,
  $$ values (0) $$, 'the Editor does not read the Private project''s calendar entry');

select results_eq(
  $$ select count(*)::int from space_plan_comments where plan_id = '00000000-0000-4000-e530-000000000002' $$,
  $$ values (0) $$, 'the Editor does not read the Private project''s comments');

select results_eq(
  $$ with u as (update space_plans set title = 'Taken over'
                where id = '00000000-0000-4000-e530-000000000002' returning id)
     select count(*)::int from u $$,
  $$ values (0) $$, 'the Editor edits no Private project they are off');

select throws_ok(
  $$ insert into crm_tasks (space_id, plan_id, title)
     values ('00000000-0000-4000-c530-00000000000a', '00000000-0000-4000-e530-000000000002', 'Blind to-do') $$,
  '42501', null, 'the Editor adds no to-do to a project they cannot read');

select throws_ok(
  $$ insert into space_plan_comments (plan_id, space_id, author_profile_id, body)
     values ('00000000-0000-4000-e530-000000000002', '00000000-0000-4000-c530-00000000000a',
             '00000000-0000-4000-b530-000000000002', 'Blind comment') $$,
  '42501', null, 'the Editor comments on no project they cannot read');

select throws_ok(
  $$ insert into space_plan_members (plan_id, profile_id, added_by)
     values ('00000000-0000-4000-e530-000000000002', '00000000-0000-4000-b530-000000000002',
             '00000000-0000-4000-b530-000000000002') $$,
  '42501', null, 'the Editor cannot add themself to a Private project');

select throws_ok(
  $$ insert into space_plans (space_id, title, stage, visibility, owner_profile_id)
     values ('00000000-0000-4000-c530-00000000000a', 'Someone else''s secret', 'plan', 'private',
             '00000000-0000-4000-b530-000000000004') $$,
  '42501', null, 'the Editor cannot make a Private project they could not read');

select lives_ok(
  $$ insert into space_plans (id, space_id, title, stage, visibility, owner_profile_id)
     values ('00000000-0000-4000-e530-000000000003', '00000000-0000-4000-c530-00000000000a',
             'The Editor''s own', 'plan', 'private', '00000000-0000-4000-b530-000000000002') $$,
  'the Editor makes a Private project of their own');

select throws_ok(
  $$ update space_plans set visibility = 'private' where id = '00000000-0000-4000-e530-000000000001' $$,
  '42501', null, 'the Editor cannot turn a project Private and lock themself out');

-- ── The Collaborator, on nothing yet ─────────────────────────────────────────────────────────────
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-4000-a530-000000000003', 'role', 'authenticated')::text, true);

select results_eq(
  $$ select count(*)::int from space_plans where space_id = '00000000-0000-4000-c530-00000000000a' $$,
  $$ values (0) $$, 'a Collaborator on no project reads no project');

select results_eq(
  $$ select title from crm_tasks where space_id = '00000000-0000-4000-c530-00000000000a' $$,
  $$ values ('Loose to-do for the Collaborator'::text) $$,
  'a Collaborator reads the loose to-do assigned to them and nothing else');

select results_eq(
  $$ with u as (update crm_tasks set status = 'done'
                where id = '00000000-0000-4000-f530-000000000003' returning id)
     select count(*)::int from u $$,
  $$ values (1) $$, 'a Collaborator ticks the loose to-do assigned to them');

-- ── Put the Collaborator on the Team project and the Editor on the Private one ───────────────────
reset role;
insert into public.space_plan_members (plan_id, profile_id, added_by) values
  ('00000000-0000-4000-e530-000000000001', '00000000-0000-4000-b530-000000000003',
   '00000000-0000-4000-b530-000000000004'),
  ('00000000-0000-4000-e530-000000000002', '00000000-0000-4000-b530-000000000002',
   '00000000-0000-4000-b530-000000000004');
set local role authenticated;

-- ── The Collaborator, on the Team project ────────────────────────────────────────────────────────
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-4000-a530-000000000003', 'role', 'authenticated')::text, true);

select results_eq(
  $$ select title from space_plans where space_id = '00000000-0000-4000-c530-00000000000a' $$,
  $$ values ('PPT Team project'::text) $$, 'the Collaborator reads the project they are on');

select results_eq(
  $$ select count(*)::int from crm_tasks where space_id = '00000000-0000-4000-c530-00000000000a' $$,
  $$ values (2) $$, 'the Collaborator reads that project''s to-do and their own loose one');

select results_eq(
  $$ with u as (update crm_tasks set status = 'done'
                where id = '00000000-0000-4000-f530-000000000001' returning id)
     select count(*)::int from u $$,
  $$ values (0) $$, 'the Collaborator does not tick a to-do that is not theirs');

select lives_ok(
  $$ insert into crm_tasks (id, space_id, plan_id, title, created_by)
     values ('00000000-0000-4000-f530-000000000005', '00000000-0000-4000-c530-00000000000a',
             '00000000-0000-4000-e530-000000000001', 'Collaborator''s own to-do',
             '00000000-0000-4000-b530-000000000003') $$,
  'the Collaborator adds a to-do on their project');

select results_eq(
  $$ with u as (update crm_tasks set status = 'done',
                       assignee_profile_id = '00000000-0000-4000-b530-000000000004'
                where id = '00000000-0000-4000-f530-000000000005' returning id)
     select count(*)::int from u $$,
  $$ values (1) $$, 'the Collaborator ticks and hands over a to-do they made');

select lives_ok(
  $$ insert into space_plan_comments (plan_id, space_id, author_profile_id, body)
     values ('00000000-0000-4000-e530-000000000001', '00000000-0000-4000-c530-00000000000a',
             '00000000-0000-4000-b530-000000000003', 'Done, hall is booked.') $$,
  'the Collaborator comments on their project');

select results_eq(
  $$ select count(*)::int from space_plan_members where plan_id = '00000000-0000-4000-e530-000000000001' $$,
  $$ values (1) $$, 'the Collaborator reads who is on their project');

select results_eq(
  $$ with u as (update space_plans set title = 'Renamed'
                where id = '00000000-0000-4000-e530-000000000001' returning id)
     select count(*)::int from u $$,
  $$ values (0) $$, 'the Collaborator does not edit the project');

select throws_ok(
  $$ insert into crm_tasks (space_id, plan_id, title)
     values ('00000000-0000-4000-c530-00000000000a', null, 'Loose extra') $$,
  '42501', null, 'the Collaborator adds no to-do outside a project');

select throws_ok(
  $$ insert into crm_tasks (space_id, plan_id, title)
     values ('00000000-0000-4000-c530-00000000000a', '00000000-0000-4000-e530-000000000002', 'Blind') $$,
  '42501', null, 'the Collaborator adds no to-do to a project they are off');

select results_eq(
  $$ with d as (delete from crm_tasks where id = '00000000-0000-4000-f530-000000000001' returning id)
     select count(*)::int from d $$,
  $$ values (0) $$, 'the Collaborator deletes no to-do');

-- ── The Editor, now on the Private project ───────────────────────────────────────────────────────
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-4000-a530-000000000002', 'role', 'authenticated')::text, true);

select results_eq(
  $$ select count(*)::int from space_plans where space_id = '00000000-0000-4000-c530-00000000000a' $$,
  $$ values (3) $$, 'on it, the Editor reads the Private project too');

select results_eq(
  $$ select count(*)::int from space_plan_comments where plan_id = '00000000-0000-4000-e530-000000000002' $$,
  $$ values (1) $$, 'and its comments');

select results_eq(
  $$ select count(*)::int from space_calendar_entries where space_id = '00000000-0000-4000-c530-00000000000a' $$,
  $$ values (1) $$, 'and its calendar entry');

-- ── The Collaborator is still off the Private project ────────────────────────────────────────────
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-4000-a530-000000000003', 'role', 'authenticated')::text, true);

select results_eq(
  $$ select count(*)::int from space_plan_comments where plan_id = '00000000-0000-4000-e530-000000000002' $$,
  $$ values (0) $$, 'the Collaborator reads nothing of a Private project they are off');

reset role;

-- ── In the catalog ───────────────────────────────────────────────────────────────────────────────
select throws_ok(
  $$ update public.space_plans set visibility = 'secret' where id = '00000000-0000-4000-e530-000000000001' $$,
  '23514', null, 'visibility takes only team or private');

select has_column('public', 'space_plans', 'accepted_at', 'a project carries accepted_at for Triage');

select * from finish();
rollback;
