-- pgTAP guard for project types, dates and status (SCAN-1417, migration 20270346900000, ADR-2001).
--
-- A project can be a feature request or a plain project as well as the older types, and nothing made
-- up. Every project carries status active by default and takes only active, deferred or done
-- (20270346960000, LIVE-2652).
-- Dates are whole days and a start never falls after the due day. Runs as the table owner on purpose:
-- this file pins the constraints and the defaults, not RLS, which the migration does not touch. Runs
-- via `supabase test db`, NOT under vitest.

begin;
select plan(10);

insert into auth.users (id, email) values
  ('00000000-0000-4000-a414-000000000001', 'projtype-owner@test.local');
insert into public.profiles (id, auth_user_id, display_name, handle) values
  ('00000000-0000-4000-b414-000000000001', '00000000-0000-4000-a414-000000000001', 'Project Type Owner', 'projtype-owner');
delete from public.profiles
where auth_user_id = '00000000-0000-4000-a414-000000000001'
  and id <> '00000000-0000-4000-b414-000000000001';

insert into public.entities (id, key, name, kind)
select gen_random_uuid(), 'labs', 'Labs', 'for_profit'
where not exists (select 1 from public.entities where key = 'labs');

insert into public.spaces (id, slug, name, type, entity_id, owner_profile_id, status, visibility) values
  ('00000000-0000-4000-c414-000000000001', 'projtype-space', 'Project Type Space', 'business',
   (select id from public.entities where key = 'labs' limit 1),
   '00000000-0000-4000-b414-000000000001', 'active', 'network');

select lives_ok($$
  insert into public.space_plans (id, space_id, title, target_kind)
  values ('00000000-0000-4000-e414-000000000001', '00000000-0000-4000-c414-000000000001',
          'Dark mode for the calendar', 'feature')
$$, 'a project can be a feature request');

select lives_ok($$
  insert into public.space_plans (space_id, title, target_kind)
  values ('00000000-0000-4000-c414-000000000001', 'Clean the studio', 'general')
$$, 'a project can be a plain project');

select throws_ok($$
  insert into public.space_plans (space_id, title, target_kind)
  values ('00000000-0000-4000-c414-000000000001', 'Made up', 'campaign')
$$, '23514', null, 'a made up type is refused');

select is(
  (select status from public.space_plans where id = '00000000-0000-4000-e414-000000000001'),
  'active',
  'a new project is active');

select lives_ok($$
  update public.space_plans set status = 'deferred'
  where id = '00000000-0000-4000-e414-000000000001'
$$, 'the owner can defer it');

select throws_ok($$
  update public.space_plans set status = 'at_risk'
  where id = '00000000-0000-4000-e414-000000000001'
$$, '23514', null, 'the retired at risk word is refused');

select throws_ok($$
  update public.space_plans set status = 'overdue'
  where id = '00000000-0000-4000-e414-000000000001'
$$, '23514', null, 'overdue is never stored');

select lives_ok($$
  update public.space_plans set start_on = '2027-01-04', due_on = '2027-01-29'
  where id = '00000000-0000-4000-e414-000000000001'
$$, 'a project takes a start and a due day');

select throws_ok($$
  update public.space_plans set start_on = '2027-02-01', due_on = '2027-01-29'
  where id = '00000000-0000-4000-e414-000000000001'
$$, '23514', null, 'a start after the due day is refused');

select is(
  (select data_type from information_schema.columns
   where table_schema = 'public' and table_name = 'space_plans' and column_name = 'due_on'),
  'date',
  'due_on is a whole day');

select * from finish();
rollback;
