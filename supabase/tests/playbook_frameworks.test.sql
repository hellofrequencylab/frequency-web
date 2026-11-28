-- pgTAP guard for frameworks (SCAN-1389, migration 20270346580000).
--
-- A playbook can carry steps with roles, say who sits in each role, and be the ONE framework its
-- Space starts when a deal is won. A framework the code ships is written into a Space once.
-- Runs as the table owner on purpose: this file pins the columns, the check and the two unique
-- indexes, not RLS, which the migration does not touch. Runs via `supabase test db`, NOT under vitest.

begin;
select plan(7);

insert into auth.users (id, email) values
  ('00000000-0000-4000-a389-000000000001', 'framework-owner@test.local');
insert into public.profiles (id, auth_user_id, display_name, handle) values
  ('00000000-0000-4000-b389-000000000001', '00000000-0000-4000-a389-000000000001', 'Framework Owner', 'framework-owner');
delete from public.profiles
where auth_user_id = '00000000-0000-4000-a389-000000000001'
  and id <> '00000000-0000-4000-b389-000000000001';

insert into public.entities (id, key, name, kind)
select gen_random_uuid(), 'labs', 'Labs', 'for_profit'
where not exists (select 1 from public.entities where key = 'labs');

insert into public.spaces (id, slug, name, type, entity_id, owner_profile_id, status, visibility) values
  ('00000000-0000-4000-c389-000000000001', 'framework-space', 'Framework Space', 'business',
   (select id from public.entities where key = 'labs' limit 1),
   '00000000-0000-4000-b389-000000000001', 'active', 'network');

select lives_ok($$
  insert into public.space_plan_playbooks (space_id, title, task_titles)
  values ('00000000-0000-4000-c389-000000000001', 'Sound bath', array['Confirm the room'])
$$, 'a plain playbook still saves with no steps');

select results_eq($$
  select steps, role_holders, runs_on, slug from public.space_plan_playbooks where title = 'Sound bath'
$$, $$ values ('[]'::jsonb, '{}'::jsonb, 'manual'::text, null::text) $$,
  'and reads as a by-hand playbook with no roles');

select lives_ok($$
  insert into public.space_plan_playbooks (space_id, slug, title, event_type, steps, role_holders, runs_on)
  values ('00000000-0000-4000-c389-000000000001', 'new-frequency-business', 'New Frequency business', 'client',
          '[{"title":"Book the kickoff call","role":"sales","offsetDays":1}]'::jsonb,
          '{"sales":"00000000-0000-4000-b389-000000000001"}'::jsonb, 'deal_won')
$$, 'a framework saves its steps, its role holders and that it runs on a won deal');

select throws_ok($$
  insert into public.space_plan_playbooks (space_id, title, runs_on)
  values ('00000000-0000-4000-c389-000000000001', 'A second one', 'deal_won')
$$, '23505', NULL, 'a Space has one framework that runs on a won deal');

select throws_ok($$
  insert into public.space_plan_playbooks (space_id, slug, title)
  values ('00000000-0000-4000-c389-000000000001', 'new-frequency-business', 'Seeded twice')
$$, '23505', NULL, 'a shipped framework is written into a Space once');

select throws_ok($$
  insert into public.space_plan_playbooks (space_id, title, runs_on)
  values ('00000000-0000-4000-c389-000000000001', 'Made up', 'whenever')
$$, '23514', NULL, 'a made-up trigger is refused');

select lives_ok($$
  insert into public.space_plan_playbooks (space_id, title)
  values ('00000000-0000-4000-c389-000000000001', 'Retreat'),
         ('00000000-0000-4000-c389-000000000001', 'Workshop')
$$, 'by-hand playbooks with no slug never collide');

select * from finish();
rollback;
