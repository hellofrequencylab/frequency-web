-- pgTAP guard for SEC-084 (migration 20270406120000): a Space's private calendar link stops working the
-- moment someone who could read it stops being able to write that Space's content. A demoted, suspended
-- or removed writer, or an owner who handed the Space on, must not keep a working bearer link. A change
-- that leaves a writer a writer, or a viewer leaving, does not touch the link. Runs via `supabase test db`,
-- NOT under vitest.

begin;
select plan(9);

insert into auth.users (id, email) values
  ('00000000-0000-4000-a084-000000000001', 'feed-owner@test.local'),
  ('00000000-0000-4000-a084-000000000002', 'feed-editor@test.local'),
  ('00000000-0000-4000-a084-000000000003', 'feed-viewer@test.local'),
  ('00000000-0000-4000-a084-000000000004', 'feed-heir@test.local');
insert into public.profiles (id, auth_user_id, display_name, handle) values
  ('00000000-0000-4000-b084-000000000001', '00000000-0000-4000-a084-000000000001', 'Feed Owner', 'feed-owner'),
  ('00000000-0000-4000-b084-000000000002', '00000000-0000-4000-a084-000000000002', 'Feed Editor', 'feed-editor'),
  ('00000000-0000-4000-b084-000000000003', '00000000-0000-4000-a084-000000000003', 'Feed Viewer', 'feed-viewer'),
  ('00000000-0000-4000-b084-000000000004', '00000000-0000-4000-a084-000000000004', 'Feed Heir', 'feed-heir');
delete from public.profiles
where auth_user_id::text like '00000000-0000-4000-a084-%'
  and id::text not like '00000000-0000-4000-b084-%';

insert into public.entities (id, key, name, kind)
select gen_random_uuid(), 'labs', 'Labs', 'for_profit'
where not exists (select 1 from public.entities where key = 'labs');

insert into public.spaces (id, slug, name, type, entity_id, owner_profile_id, status, visibility) values
  ('00000000-0000-4000-c084-000000000001', 'feed-revoke-space', 'Feed Revoke Space', 'business',
   (select id from public.entities where key = 'labs' limit 1),
   '00000000-0000-4000-b084-000000000001', 'active', 'network');

insert into public.space_members (space_id, profile_id, role, status) values
  ('00000000-0000-4000-c084-000000000001', '00000000-0000-4000-b084-000000000002', 'editor', 'active'),
  ('00000000-0000-4000-c084-000000000001', '00000000-0000-4000-b084-000000000003', 'viewer', 'active');

create or replace function pg_temp.mint_feed() returns void language sql as $$
  insert into public.space_calendar_private_feeds (space_id, token, created_by)
  values ('00000000-0000-4000-c084-000000000001', md5(gen_random_uuid()::text), '00000000-0000-4000-b084-000000000001');
$$;
create or replace function pg_temp.live_feeds() returns bigint language sql as $$
  select count(*) from public.space_calendar_private_feeds
  where space_id = '00000000-0000-4000-c084-000000000001' and revoked_at is null;
$$;

select pg_temp.mint_feed();

-- A writer staying a writer: editor -> admin keeps the link.
update public.space_members set role = 'admin'
 where space_id = '00000000-0000-4000-c084-000000000001' and profile_id = '00000000-0000-4000-b084-000000000002';
select is(pg_temp.live_feeds(), 1::bigint, 'a writer moved up to admin leaves the link working');

-- A viewer leaving never could read the link: nothing changes.
delete from public.space_members
 where space_id = '00000000-0000-4000-c084-000000000001' and profile_id = '00000000-0000-4000-b084-000000000003';
select is(pg_temp.live_feeds(), 1::bigint, 'a viewer leaving leaves the link working');

-- A writer moved down to viewer: the link is revoked.
update public.space_members set role = 'viewer'
 where space_id = '00000000-0000-4000-c084-000000000001' and profile_id = '00000000-0000-4000-b084-000000000002';
select is(pg_temp.live_feeds(), 0::bigint, 'a writer moved down to viewer revokes the link');

-- A writer suspended: the link is revoked.
update public.space_members set role = 'editor', status = 'active'
 where space_id = '00000000-0000-4000-c084-000000000001' and profile_id = '00000000-0000-4000-b084-000000000002';
select pg_temp.mint_feed();
update public.space_members set status = 'suspended'
 where space_id = '00000000-0000-4000-c084-000000000001' and profile_id = '00000000-0000-4000-b084-000000000002';
select is(pg_temp.live_feeds(), 0::bigint, 'a writer suspended revokes the link');

-- A writer removed: the link is revoked.
update public.space_members set status = 'active'
 where space_id = '00000000-0000-4000-c084-000000000001' and profile_id = '00000000-0000-4000-b084-000000000002';
select pg_temp.mint_feed();
delete from public.space_members
 where space_id = '00000000-0000-4000-c084-000000000001' and profile_id = '00000000-0000-4000-b084-000000000002';
select is(pg_temp.live_feeds(), 0::bigint, 'a writer removed revokes the link');

-- The owner hands the Space on: the old owner's copy stops working.
select pg_temp.mint_feed();
update public.spaces set owner_profile_id = '00000000-0000-4000-b084-000000000004'
 where id = '00000000-0000-4000-c084-000000000001';
select is(pg_temp.live_feeds(), 0::bigint, 'a change of owner revokes the link');

-- Platform staff losing the staff role: every live link is revoked (staff can read any feed row).
select pg_temp.mint_feed();
update public.profiles set web_role = 'admin' where id = '00000000-0000-4000-b084-000000000003';
update public.profiles set web_role = 'none' where id = '00000000-0000-4000-b084-000000000003';
select is(pg_temp.live_feeds(), 0::bigint, 'staff losing the admin role revokes the link');

-- Platform staff deactivated: every live link is revoked. is_active is guarded to service_role
-- (the account action runs there), so the change is made under that claim.
select pg_temp.mint_feed();
select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
update public.profiles set web_role = 'janitor', is_active = true where id = '00000000-0000-4000-b084-000000000003';
update public.profiles set is_active = false where id = '00000000-0000-4000-b084-000000000003';
select is(pg_temp.live_feeds(), 0::bigint, 'staff deactivated revokes the link');

-- Nobody can call the revoke helper from the browser.
select is(
  has_function_privilege('authenticated', 'private.revoke_space_private_feeds(uuid)', 'execute'),
  false, 'authenticated cannot call the revoke helper');

select * from finish();
rollback;
