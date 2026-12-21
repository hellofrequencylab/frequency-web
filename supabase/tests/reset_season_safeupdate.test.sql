-- pgTAP guard: reset_season() carries no DELETE without a WHERE clause (SCAN-1645).
--
-- PostgREST's authenticator preloads `safeupdate`, which raises sqlstate 21000 on a DELETE or UPDATE
-- with no WHERE clause, inside SECURITY DEFINER functions too. On 2026-12-21 the season-go-live cron's
-- solstice rollover failed on reset_season()'s bare `delete from challenge_progress;`. The hook cannot
-- be loaded in the CI database (ADR-1547, 42501), so this file asks the function's own definition the
-- question safeupdate asks at plan time, as refresh_resonance_density_cells_safeupdate.test.sql does.
--
-- Runs via `supabase test db` (see supabase/tests/README.md), NOT under vitest.

begin;
select plan(1);

select doesnt_match(
  lower(regexp_replace(pg_get_functiondef('public.reset_season()'::regprocedure), '\s+', ' ', 'g')),
  'delete from [a-z_."]+ *;',
  'reset_season() carries no DELETE without a WHERE clause (the bare delete raised 21000 under safeupdate at the 2026-12-21 rollover)'
);

select * from finish();
rollback;
