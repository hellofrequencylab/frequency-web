-- LIVE-3003 (owner 2026-12-02): two new quick builders, Post Your Event (/post-your-event) and Start a Series
-- (/start-a-series), the door first outreach to local hosts opens. Their signed-out drafts are saved in
-- public.feature_drafts like the other four builders' (SCAN-1368, 20270346590000_feature_drafts.sql), whose CHECK on
-- feature only admits 'spotlight', 'space', 'website' and 'email'. This widens that CHECK to admit 'event' and
-- 'series' (lib/feature-builder/catalog.ts FeatureId). Nothing else changes: no column, no row, no grant.
--
-- The inline CHECK in 20270346590000 carries Postgres's default name, feature_drafts_feature_check. It is dropped if
-- it exists and added again, wider, under the same name, so this runs again safely.
--
-- Until this is applied, the server copy of an event or series draft is refused by the CHECK. The claim action never
-- fails on that (lib/feature-builder/actions.ts): the hold cookie still carries the draft, so a link opened in the
-- same browser, and Google sign in, still finish it. What is lost is the link opened in another browser and the
-- 1h/1d/3d reminders. The other four builders are untouched either way.
--
-- ROLLBACK (only once no 'event' or 'series' row remains):
--   alter table public.feature_drafts drop constraint if exists feature_drafts_feature_check;
--   alter table public.feature_drafts add constraint feature_drafts_feature_check
--     check (feature in ('spotlight', 'space', 'website', 'email'));
--
-- House style: additive and idempotent, no em or en dashes.
--
-- APPLY AFTER MERGE, never before (docs/DATABASE.md): execute_sql for the DDL, then the schema_migrations row at this
-- file's own version and name, never apply_migration.

begin;

alter table public.feature_drafts drop constraint if exists feature_drafts_feature_check;
alter table public.feature_drafts add constraint feature_drafts_feature_check
  check (feature in ('spotlight', 'space', 'website', 'email', 'event', 'series'));

comment on table public.feature_drafts is
  'SCAN-1368: a signed-out visitor''s quick builder draft (spotlight, space, website, email, and since LIVE-3003 event and series), saved when they ask for the sign-in link, so the link works in another browser and the 1h/1d/3d reminders can run. One open row per (lower(email), feature). Draft JSON capped at 8KB, never a picture. Service role only (RLS on, no policy). Purged after purge_after by the reminder cron.';

commit;
