-- LIVE-3481 (found 2026-12-10 testing LIVE-3480 live): feature_drafts.feature only allowed the four builders it was
-- made for (spotlight, space, website, email), so every Post Your Event and Start a Series draft was refused at the
-- insert. Since LIVE-3003 the event and series builders' "Email me a link" claim and, since LIVE-3480, the "Save my
-- draft" step wrote nothing on the server: no cross-device finish and no come-back reminders for either. The signup
-- lead was written (a separate table), the draft was not. This widens the check to the catalog's six builders
-- (lib/feature-builder/catalog.ts FeatureId).
--
-- Additive and idempotent: the constraint is dropped if it exists and added again with the wider list. No row is
-- touched; every existing row already passes. House style: no em or en dashes.

begin;

alter table public.feature_drafts drop constraint if exists feature_drafts_feature_check;
alter table public.feature_drafts
  add constraint feature_drafts_feature_check
  check (feature in ('spotlight', 'space', 'website', 'email', 'event', 'series'));

commit;
