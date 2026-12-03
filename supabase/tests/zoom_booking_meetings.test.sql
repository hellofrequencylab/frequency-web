-- Zoom meetings for bookings (BOOK-024, migration 20270347850000).
--
-- profile_zoom_connections holds each person's sealed Zoom tokens. It is service-role only: RLS on,
-- no policies, and no table privilege for anon or authenticated, so a signed-in member's own key can
-- never read another person's row (or their own). The booking and service columns exist with their
-- checks, so a bad meeting id or a non-Zoom join link is refused by the database too.
--
-- Runs via `supabase test db` (see supabase/tests/README.md), NOT under vitest.

begin;
select plan(9);

select has_table('public', 'profile_zoom_connections', 'the Zoom connections table exists');
select ok(
  (select relrowsecurity from pg_class where oid = 'public.profile_zoom_connections'::regclass),
  'RLS is on for profile_zoom_connections'
);
select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'profile_zoom_connections'),
  0,
  'profile_zoom_connections has no policies (service role only)'
);
select ok(not has_table_privilege('anon', 'public.profile_zoom_connections', 'select'), 'anon cannot read Zoom connections');
select ok(not has_table_privilege('authenticated', 'public.profile_zoom_connections', 'select'), 'authenticated cannot read Zoom connections');
select ok(not has_table_privilege('authenticated', 'public.profile_zoom_connections', 'insert'), 'authenticated cannot write Zoom connections');

select has_column('public', 'space_service_types', 'meeting_provider', 'a service can be set to Zoom');
select has_column('public', 'space_bookings', 'meeting_join_url', 'a booking stores its meeting link');
select ok(
  exists (select 1 from pg_constraint where conname = 'space_bookings_meeting_shape_check'),
  'a booking meeting must be a Zoom id and a zoom.us https link, or nothing'
);

select * from finish();
rollback;
