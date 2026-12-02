-- THE OWNER'S REMIX SWITCH ON A JOURNEY (JRN-035, owner 2026-12-01).
--
-- Journeys are open to remix like open source: free and community Journeys are open by default, a
-- paid Space Journey is closed until its owner opens it, and Core Courses are never remixed. This is
-- the owner's choice, one nullable column:
--   null       the default for its kind (lib/journeys/remix-policy.ts remixModeFor)
--   'full'     a remix copies everything, lessons included
--   'outline'  a remix copies the weeks, titles and practice links, not the lesson text or media
--   'off'      no remixing
-- Core Courses ignore the column in code (isHouseProgram wins). Additive + idempotent; no backfill,
-- so every existing Journey keeps exactly the behaviour it has today.
--
-- APPLY AFTER MERGE, never before (docs/DATABASE.md). The code reads this column fail-safe: until it
-- is applied every Journey reads the default for its kind and the switch cannot save.
--
-- ROLLBACK:
--   alter table public.journey_plans drop column if exists remix_mode;

alter table public.journey_plans
  add column if not exists remix_mode text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'journey_plans_remix_mode_check'
      and conrelid = 'public.journey_plans'::regclass
  ) then
    alter table public.journey_plans
      add constraint journey_plans_remix_mode_check
      check (remix_mode is null or remix_mode in ('off', 'outline', 'full'));
  end if;
end $$;

comment on column public.journey_plans.remix_mode is
  'The owner''s remix choice (JRN-035): null = the default for its kind (free open, paid closed), full = copy everything, outline = structure without lesson text or media, off = no remix. Core Courses are never remixed whatever this says.';
