-- CLIENT PLANS (SCAN-1388, owner ruling 2026-11-28: "The whole path, in order").
-- A deal on the pipeline can open a Plan about that client: the project the team works once the
-- sale is real. Plans already carry everything a client project needs (an owner, to-dos with holders
-- and due dates, comments, the calendar, Work and Inbox). What they could not be is ABOUT a client:
-- `target_kind` offered event, journey, program and maintenance only, and a Plan had no link back to
-- the deal or the person it was started for.
--
-- Per the layer's own rule (a later need is one value on an existing column, never a new table) this
-- adds ONE value to the `target_kind` check, 'client', and TWO nullable link columns:
--   · deal_id    the pipeline deal this Plan was opened from (crm_deals).
--   · contact_id the person the Plan is about (contacts), copied from the deal when it names one.
-- Both are `on delete set null`: deleting a deal or a contact never deletes the team's work.
--
-- ONE LIVE PLAN PER DEAL. The partial unique index makes "open the Client Plan" idempotent in the
-- database, not only in the app: two people pressing the button at once get one Plan, and the loser
-- re-reads the winner's. An archived Plan leaves the index, so a cancelled client project can be
-- started again.
--
-- RLS is unchanged. A client Plan is a row of space_plans in the deal's own Space, so the existing
-- policies (the Space's editors, an accepted co-host share, site admins read) already decide who
-- sees it. The link columns add no new reader.
--
-- House style: additive + idempotent (the constraint is dropped IF EXISTS and re-created under the
-- same name; columns and indexes are IF NOT EXISTS). Rollback: drop the three indexes, drop the two
-- columns, and re-add the check without 'client' once no row uses it.

alter table public.space_plans
  drop constraint if exists space_plans_target_kind_check;

alter table public.space_plans
  add constraint space_plans_target_kind_check
  check (target_kind in ('event', 'journey', 'program', 'maintenance', 'client'));

comment on column public.space_plans.target_kind is
  'event | journey | program | maintenance | client. What the Plan is for. client = a client project opened from a pipeline deal (SCAN-1388); it has no Studio to open.';

alter table public.space_plans
  add column if not exists deal_id uuid references public.crm_deals(id) on delete set null;

alter table public.space_plans
  add column if not exists contact_id uuid references public.contacts(id) on delete set null;

comment on column public.space_plans.deal_id is
  'The pipeline deal a client Plan was opened from (SCAN-1388). Null for every other Plan.';
comment on column public.space_plans.contact_id is
  'The contact a client Plan is about, copied from its deal (SCAN-1388). Null when the deal names nobody.';

-- One live Plan per deal. Also the covering index for the deal_id foreign key.
create unique index if not exists space_plans_deal_live_uniq
  on public.space_plans (deal_id)
  where deal_id is not null and archived_at is null;

-- Covering indexes for the two new foreign keys (HYG-127: a FK with no index makes every delete of
-- the referenced row scan this table). Partial, because the rows that carry NULL are never the ones
-- a referential check asks for. The unique index above is partial on archived_at too, so it cannot
-- cover a check against an archived Plan's deal; this one can.
create index if not exists space_plans_deal_id_idx
  on public.space_plans (deal_id)
  where deal_id is not null;

create index if not exists space_plans_contact_id_idx
  on public.space_plans (contact_id)
  where contact_id is not null;
