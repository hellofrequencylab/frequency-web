-- FRAMEWORKS: A PLAYBOOK WITH ROLES (SCAN-1389, owner ruling 2026-11-28: first framework is
-- "New Frequency business").
-- A playbook was a list of to-do TITLES (`task_titles text[]`), so every to-do copied from one
-- started with no holder and no due date, and nothing connected a playbook to a won deal. A
-- framework is the same playbook row with three more facts:
--   · steps        jsonb  [{ "title", "role", "offsetDays" }]: the to-do, the role that does it
--                         (sales | setup | success | null) and the days after the start it is due.
--   · role_holders jsonb  { "sales": <profile id>, ... }: who sits in each role in this Space. A
--                         role is a seat, so one edit reassigns every future client.
--   · runs_on      text   'manual' (started by hand, as before) or 'deal_won' (the framework a won
--                         deal starts on its Client Plan). One per Space.
--   · slug         text   set only on a framework the code ships, so seeding it twice is a no-op.
-- Shape and validation live in lib/calendar/playbooks.ts (parsePlaybookSteps, parseRoleHolders);
-- `task_titles` stays and is still read for a playbook with no steps.
--
-- RLS is unchanged: the new columns ride the existing space_plan_playbooks policies (the Space's
-- editors write, site admins read). Nothing here is public.
--
-- House style: additive + idempotent (columns and indexes are IF NOT EXISTS; the check is dropped
-- IF EXISTS and re-created under the same name). Rollback: drop the two indexes, the check and the
-- four columns.

alter table public.space_plan_playbooks
  add column if not exists steps jsonb not null default '[]'::jsonb;

alter table public.space_plan_playbooks
  add column if not exists role_holders jsonb not null default '{}'::jsonb;

alter table public.space_plan_playbooks
  add column if not exists runs_on text not null default 'manual';

alter table public.space_plan_playbooks
  add column if not exists slug text;

alter table public.space_plan_playbooks
  drop constraint if exists space_plan_playbooks_runs_on_check;

alter table public.space_plan_playbooks
  add constraint space_plan_playbooks_runs_on_check
  check (runs_on in ('manual', 'deal_won'));

comment on column public.space_plan_playbooks.steps is
  'JSON array of {title, role, offsetDays}: a framework''s to-dos with the role that holds each and the days after the start it is due (SCAN-1389). Validated in lib/calendar/playbooks.ts. Empty for a plain playbook, which still uses task_titles.';
comment on column public.space_plan_playbooks.role_holders is
  'JSON object {sales|setup|success: profile id}: who sits in each role in this Space (SCAN-1389). A missing role falls to the deal''s holder.';
comment on column public.space_plan_playbooks.runs_on is
  'manual | deal_won. deal_won = the framework a won deal starts on its Client Plan (SCAN-1389). One per Space.';
comment on column public.space_plan_playbooks.slug is
  'Set only on a framework the code ships (lib/calendar/playbooks.ts FRAMEWORK_SEEDS), so seeding is idempotent. Null for a playbook a person made.';

-- One framework per Space runs when a deal is won.
create unique index if not exists space_plan_playbooks_deal_won_uniq
  on public.space_plan_playbooks (space_id)
  where runs_on = 'deal_won';

-- A shipped framework is written into a Space once.
create unique index if not exists space_plan_playbooks_space_slug_uniq
  on public.space_plan_playbooks (space_id, slug)
  where slug is not null;
