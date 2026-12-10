-- pgTAP behavioral guard for the quick builder drafts (migration 20270346590000, SCAN-1368).
--
-- Pinned here:
--   1. THE POSTURE. feature_drafts and feature_draft_email_log are service-role only: RLS on, no policy, and anon /
--      authenticated hold no privilege at all. A row carries a visitor's draft and address.
--   2. THE CEILINGS. A draft past 8KB and an unknown builder are refused by the table, not only by the app, because
--      the writer is a public action. purge_after lands 30 days out by default.
--   3. ONE OPEN DRAFT per address and builder (case-insensitive), so one person gets one reminder sequence; a finished
--      draft frees the slot for the next build.
--   4. ONE CLAIM per (draft, kind) in the log, so two overlapping cron runs cannot both send.
--
-- Runs via `supabase test db` (see supabase/tests/README.md), NOT under vitest.

begin;
select plan(21);

-- ── 1. Posture ──────────────────────────────────────────────────────────────────────────────────

select has_table('public', 'feature_drafts', 'feature_drafts exists');
select is((select relrowsecurity from pg_class where oid = 'public.feature_drafts'::regclass), true, 'RLS is on');
select is(
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'feature_drafts'),
  0::bigint, 'and there is no policy: deny-all by design (scripts/rls-deny-all.txt)');
select is(has_table_privilege('anon', 'public.feature_drafts', 'select'), false, 'anon cannot select');
select is(has_table_privilege('anon', 'public.feature_drafts', 'insert'), false, 'anon cannot insert');
select is(has_table_privilege('authenticated', 'public.feature_drafts', 'select'), false, 'authenticated cannot select');
select is(has_table_privilege('authenticated', 'public.feature_drafts', 'update'), false, 'authenticated cannot update');

select has_table('public', 'feature_draft_email_log', 'feature_draft_email_log exists');
select is((select relrowsecurity from pg_class where oid = 'public.feature_draft_email_log'::regclass), true, 'the log has RLS on');
select is(has_table_privilege('anon', 'public.feature_draft_email_log', 'select'), false, 'anon cannot read the log');
select is(has_table_privilege('authenticated', 'public.feature_draft_email_log', 'insert'), false, 'authenticated cannot write the log');

-- ── 2. Ceilings ─────────────────────────────────────────────────────────────────────────────────

select lives_ok(
  $q$insert into public.feature_drafts (feature, email, draft, tz)
     values ('spotlight', 'draft@test.local', '{"name":"Sam","line":"Hi"}'::jsonb, 'Europe/Lisbon')$q$,
  'a well-formed draft row inserts');
select ok(
  (select purge_after between now() + interval '29 days' and now() + interval '31 days'
     from public.feature_drafts where email = 'draft@test.local'),
  'purge_after defaults to 30 days out');
select throws_ok(
  $q$insert into public.feature_drafts (feature, email, draft)
     values ('email', 'big@test.local', ('{"body":"' || repeat('x', 9000) || '"}')::jsonb)$q$,
  '23514', null, 'a draft past 8KB is refused by the table');
select throws_ok(
  $q$insert into public.feature_drafts (feature, email) values ('store', 'store@test.local')$q$,
  '23514', null, 'an unknown builder is refused');
-- LIVE-3481: the event and series builders keep their drafts too (Post Your Event, Start a Series).
select lives_ok(
  $q$insert into public.feature_drafts (feature, email, draft, tz)
     values ('event', 'event@test.local', '{"title":"Sound bath","place":"Online"}'::jsonb, 'America/Los_Angeles')$q$,
  'an event draft inserts, even half typed');
select lives_ok(
  $q$insert into public.feature_drafts (feature, email) values ('series', 'series@test.local')$q$,
  'a series draft inserts');

-- ── 3. One open draft per address and builder ───────────────────────────────────────────────────

select throws_ok(
  $q$insert into public.feature_drafts (feature, email) values ('spotlight', 'DRAFT@test.local')$q$,
  '23505', null, 'a second open spotlight draft for the same address is refused, whatever the case');
update public.feature_drafts set finished_at = now() where email = 'draft@test.local';
select lives_ok(
  $q$insert into public.feature_drafts (feature, email) values ('spotlight', 'draft@test.local')$q$,
  'a finished draft frees the slot for the next build');

-- ── 4. One claim per (draft, kind) ──────────────────────────────────────────────────────────────

insert into public.feature_draft_email_log (draft_id, trigger_kind)
  select id, 'draft_1h' from public.feature_drafts where email = 'draft@test.local' and finished_at is null;
select throws_ok(
  $q$insert into public.feature_draft_email_log (draft_id, trigger_kind)
     select id, 'draft_1h' from public.feature_drafts where email = 'draft@test.local' and finished_at is null$q$,
  '23505', null, 'a second claim of the same kind for the same draft is refused');
select is(
  (select count(*) from public.feature_draft_email_log l join public.feature_drafts d on d.id = l.draft_id where d.email = 'draft@test.local'),
  1::bigint, 'and exactly one claim stands');

select * from finish();
rollback;
