-- pgTAP guard for Client Plans (SCAN-1388, migration 20270346570000).
--
-- A Plan can be about a client: `target_kind` takes 'client' and nothing made up, a deal has ONE
-- live Client Plan (a second is refused, so two people pressing the button get one Plan), an
-- archived Plan frees the deal for a fresh one, and deleting the deal keeps the team's work.
-- Runs as the table owner on purpose: this file pins the constraint and the indexes, not RLS, which
-- the migration does not touch. Runs via `supabase test db`, NOT under vitest.

begin;
select plan(7);

insert into auth.users (id, email) values
  ('00000000-0000-4000-a388-000000000001', 'clientplan-owner@test.local');
insert into public.profiles (id, auth_user_id, display_name, handle) values
  ('00000000-0000-4000-b388-000000000001', '00000000-0000-4000-a388-000000000001', 'Client Plan Owner', 'clientplan-owner');
delete from public.profiles
where auth_user_id = '00000000-0000-4000-a388-000000000001'
  and id <> '00000000-0000-4000-b388-000000000001';

insert into public.entities (id, key, name, kind)
select gen_random_uuid(), 'labs', 'Labs', 'for_profit'
where not exists (select 1 from public.entities where key = 'labs');

insert into public.spaces (id, slug, name, type, entity_id, owner_profile_id, status, visibility) values
  ('00000000-0000-4000-c388-000000000001', 'clientplan-space', 'Client Plan Space', 'business',
   (select id from public.entities where key = 'labs' limit 1),
   '00000000-0000-4000-b388-000000000001', 'active', 'network');

insert into public.crm_deals (id, title, contact_name, space_id) values
  ('00000000-0000-4000-d388-000000000001', 'Business Founding Year', 'Awesome Possum',
   '00000000-0000-4000-c388-000000000001');

select lives_ok($$
  insert into public.space_plans (id, space_id, title, target_kind, deal_id)
  values ('00000000-0000-4000-e388-000000000001', '00000000-0000-4000-c388-000000000001',
          'Awesome Possum: Business Founding Year', 'client', '00000000-0000-4000-d388-000000000001')
$$, 'a Plan can be about a client and name its deal');

select throws_ok($$
  insert into public.space_plans (space_id, title, target_kind, deal_id)
  values ('00000000-0000-4000-c388-000000000001', 'A second one', 'client',
          '00000000-0000-4000-d388-000000000001')
$$, '23505', NULL, 'a deal has one live Client Plan');

select throws_ok($$
  insert into public.space_plans (space_id, title, target_kind)
  values ('00000000-0000-4000-c388-000000000001', 'Made up', 'customer')
$$, '23514', NULL, 'a made-up Plan kind is still refused');

select lives_ok($$
  insert into public.space_plans (space_id, title, target_kind)
  values ('00000000-0000-4000-c388-000000000001', 'Fix the sign', 'maintenance')
$$, 'the kinds that existed before still save');

update public.space_plans set archived_at = now()
where id = '00000000-0000-4000-e388-000000000001';

select lives_ok($$
  insert into public.space_plans (id, space_id, title, target_kind, deal_id)
  values ('00000000-0000-4000-e388-000000000002', '00000000-0000-4000-c388-000000000001',
          'Awesome Possum: second go', 'client', '00000000-0000-4000-d388-000000000001')
$$, 'an archived Client Plan frees its deal for a fresh one');

delete from public.crm_deals where id = '00000000-0000-4000-d388-000000000001';

select results_eq($$
  select count(*)::int from public.space_plans
  where id in ('00000000-0000-4000-e388-000000000001', '00000000-0000-4000-e388-000000000002')
$$, $$ values (2) $$, 'deleting the deal keeps the Plans');

select results_eq($$
  select count(*)::int from public.space_plans
  where id in ('00000000-0000-4000-e388-000000000001', '00000000-0000-4000-e388-000000000002')
    and deal_id is not null
$$, $$ values (0) $$, 'and only unlinks them');

select * from finish();
rollback;
