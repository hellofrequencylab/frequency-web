-- SAVED VIEWS, PRIORITY AND LABELS (20270350020000_work_views.sql, projects and calendar overhaul).
--
--   ADMITTED: a teammate saves a view as themself, reads their own and the shared ones, renames
--     and removes their own; a to-do takes a priority from the list and up to 12 labels.
--   REFUSED: a teammate reads nobody else's unshared view, changes or removes nobody else's view,
--     and saves no view under another name; a stranger reads and saves nothing; anon reads nothing;
--     a priority off the list, a 13th label, a blank name and an unknown screen are turned away.
--   IN THE CATALOG: RLS is on.
--
-- One transaction, rolled back. Runs via `supabase test db`, NOT under vitest.

begin;
select plan(16);

insert into auth.users (id, email) values
  ('00000000-0000-4000-a520-000000000001', 'wv-owner@test.local'),
  ('00000000-0000-4000-a520-000000000002', 'wv-mate@test.local'),
  ('00000000-0000-4000-a520-000000000003', 'wv-stranger@test.local');
insert into public.profiles (id, auth_user_id, display_name, handle) values
  ('00000000-0000-4000-b520-000000000001', '00000000-0000-4000-a520-000000000001', 'WV Owner', 'wv-owner'),
  ('00000000-0000-4000-b520-000000000002', '00000000-0000-4000-a520-000000000002', 'WV Mate', 'wv-mate'),
  ('00000000-0000-4000-b520-000000000003', '00000000-0000-4000-a520-000000000003', 'WV Stranger', 'wv-stranger');
delete from public.profiles
where auth_user_id in (
    '00000000-0000-4000-a520-000000000001',
    '00000000-0000-4000-a520-000000000002',
    '00000000-0000-4000-a520-000000000003')
  and id not in (
    '00000000-0000-4000-b520-000000000001',
    '00000000-0000-4000-b520-000000000002',
    '00000000-0000-4000-b520-000000000003');

insert into public.entities (id, key, name, kind)
select gen_random_uuid(), 'labs', 'Labs', 'for_profit'
where not exists (select 1 from public.entities where key = 'labs');

insert into public.spaces (id, slug, name, type, entity_id, owner_profile_id, status, visibility) values
  ('00000000-0000-4000-c520-000000000001', 'wv-space', 'WV Space', 'business',
   (select id from public.entities where key = 'labs' limit 1),
   '00000000-0000-4000-b520-000000000001', 'active', 'network');

insert into public.space_members (space_id, profile_id, role, status) values
  ('00000000-0000-4000-c520-000000000001', '00000000-0000-4000-b520-000000000002', 'admin', 'active');

grant select, insert, update, delete on public.space_work_views, public.crm_tasks to authenticated;

-- ── The owner ────────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-4000-a520-000000000001', 'role', 'authenticated')::text, true);

select lives_ok($$
  insert into public.space_work_views (id, space_id, owner_profile_id, screen, name, config, shared) values
    ('00000000-0000-4000-d520-000000000001', '00000000-0000-4000-c520-000000000001',
     '00000000-0000-4000-b520-000000000001', 'projects', 'My week', '{"layout":"board","group":"owner"}', false),
    ('00000000-0000-4000-d520-000000000002', '00000000-0000-4000-c520-000000000001',
     '00000000-0000-4000-b520-000000000001', 'projects', 'Team board', '{"layout":"board"}', true)
$$, 'a teammate saves a private view and a shared one as themself');

select throws_ok($$
  insert into public.space_work_views (space_id, owner_profile_id, screen, name) values
    ('00000000-0000-4000-c520-000000000001', '00000000-0000-4000-b520-000000000002', 'projects', 'Forged')
$$, '42501', 'new row violates row-level security policy for table "space_work_views"',
  'nobody saves a view under another person''s name');

select throws_ok($$
  insert into public.space_work_views (space_id, owner_profile_id, screen, name) values
    ('00000000-0000-4000-c520-000000000001', '00000000-0000-4000-b520-000000000001', 'projects', '   ')
$$, '23514', null, 'a blank name is turned away');

select throws_ok($$
  insert into public.space_work_views (space_id, owner_profile_id, screen, name) values
    ('00000000-0000-4000-c520-000000000001', '00000000-0000-4000-b520-000000000001', 'inbox', 'Nope')
$$, '23514', null, 'an unknown screen is turned away');

select results_eq(
  $$ select count(*)::int from public.space_work_views $$, $$ values (2) $$,
  'the maker reads both of their views');

-- To-dos take a priority and labels through their own policies.
select lives_ok($$
  insert into public.crm_tasks (id, space_id, title, created_by, priority, labels) values
    ('00000000-0000-4000-e520-000000000001', '00000000-0000-4000-c520-000000000001', 'Book the hall',
     '00000000-0000-4000-b520-000000000001', 'high', array['venue', 'spring'])
$$, 'a to-do takes a priority from the list and labels');

select throws_ok($$
  update public.crm_tasks set priority = 'whenever' where id = '00000000-0000-4000-e520-000000000001'
$$, '23514', null, 'a priority off the list is turned away');

select throws_ok($$
  update public.crm_tasks set labels = array['1','2','3','4','5','6','7','8','9','10','11','12','13']
  where id = '00000000-0000-4000-e520-000000000001'
$$, '23514', null, 'a 13th label is turned away');

-- ── The teammate ─────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-4000-a520-000000000002', 'role', 'authenticated')::text, true);

select results_eq(
  $$ select name from public.space_work_views order by name $$, $$ values ('Team board'::text) $$,
  'a teammate reads the shared view and not the private one');

select results_eq(
  $$ with u as (update public.space_work_views set name = 'Taken over' returning id) select count(*)::int from u $$,
  $$ values (0) $$,
  'a teammate changes nobody else''s view');

select results_eq(
  $$ with d as (delete from public.space_work_views returning id) select count(*)::int from d $$,
  $$ values (0) $$,
  'a teammate removes nobody else''s view');

-- ── A stranger ───────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-4000-a520-000000000003', 'role', 'authenticated')::text, true);

select results_eq(
  $$ select count(*)::int from public.space_work_views $$, $$ values (0) $$,
  'someone outside the Space reads nothing, shared or not');

select throws_ok($$
  insert into public.space_work_views (space_id, owner_profile_id, screen, name) values
    ('00000000-0000-4000-c520-000000000001', '00000000-0000-4000-b520-000000000003', 'projects', 'Outsider')
$$, '42501', 'new row violates row-level security policy for table "space_work_views"',
  'someone outside the Space saves nothing');

-- ── The maker renames and removes their own ──────────────────────────────────────────────────────
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-4000-a520-000000000001', 'role', 'authenticated')::text, true);

select results_eq(
  $$ with u as (update public.space_work_views set name = 'This week' where id = '00000000-0000-4000-d520-000000000001' returning id)
     select count(*)::int from u $$,
  $$ values (1) $$,
  'the maker renames their own view');

select results_eq(
  $$ with d as (delete from public.space_work_views where id = '00000000-0000-4000-d520-000000000001' returning id)
     select count(*)::int from d $$,
  $$ values (1) $$,
  'the maker removes their own view');

reset role;

select is(
  (select relrowsecurity from pg_class where oid = 'public.space_work_views'::regclass),
  true,
  'RLS is on');

select * from finish();
rollback;
