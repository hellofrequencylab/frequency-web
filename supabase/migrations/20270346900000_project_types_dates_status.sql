-- PROJECTS ARE ONE THING (owner 2026-12-01: "Consolidate everything into Projects. Deals can be a type
-- of project. Event can be another. Feature Request another"; ADR-2001, SCAN-1414).
-- A Project is a row of space_plans and its type is `target_kind`. This migration does three things,
-- all additive, all on the existing table (a later need is a value on an existing column or one more
-- column, never a new table):
--
--   1. TWO MORE TYPES on the target_kind check: 'feature' (a feature request) and 'general' (a
--      plain project with no Studio behind it). The existing values keep their meaning; 'client' is
--      shown as Deal.
--   2. DATES AND STATUS for every project: start_on and due_on (calendar dates, no time, so a project
--      bar on the calendar spans whole days), and status, which the owner picks: on_track, at_risk,
--      blocked, done (owner ruling 2026-12-01). Overdue is never stored: the app derives it from
--      due_on < today and status <> 'done'.
--   3. EVERY DEAL GETS ITS PROJECT. Deals are a kind of project now, so each open or won deal in a
--      Space that has no live project yet gets one: target_kind 'client', stage client_setup, linked
--      by deal_id, titled like the app titles a client project (lib/crm/client-plan.ts
--      clientPlanTitle: "Contact: Deal", or whichever one exists). The unique index
--      space_plans_deal_live_uniq already makes this safe to run twice.
--
-- RLS is unchanged: new columns on an existing row, new rows in the deal's own Space.
-- Rollback: archive the backfilled rows (links carry the deal link, created_at = this run), drop the
-- three columns and the index, and re-add the check without 'feature' and 'general' once no row uses
-- them.

alter table public.space_plans
  drop constraint if exists space_plans_target_kind_check;

alter table public.space_plans
  add constraint space_plans_target_kind_check
  check (target_kind in ('event', 'journey', 'program', 'maintenance', 'client', 'feature', 'general'));

comment on column public.space_plans.target_kind is
  'The project type: event | journey | program | maintenance | client (shown as Deal) | feature (a feature request) | general (a plain project). ADR-2001.';

alter table public.space_plans add column if not exists start_on date;
alter table public.space_plans add column if not exists due_on date;
alter table public.space_plans add column if not exists status text not null default 'on_track';

alter table public.space_plans
  drop constraint if exists space_plans_status_check;
alter table public.space_plans
  add constraint space_plans_status_check
  check (status in ('on_track', 'at_risk', 'blocked', 'done'));

alter table public.space_plans
  drop constraint if exists space_plans_dates_order_check;
alter table public.space_plans
  add constraint space_plans_dates_order_check
  check (start_on is null or due_on is null or start_on <= due_on);

comment on column public.space_plans.start_on is 'The day work on the project starts. Null = not set.';
comment on column public.space_plans.due_on is 'The day the project is due. Overdue is derived in the app (due_on < today and status <> done), never stored.';
comment on column public.space_plans.status is 'The owner''s read: on_track | at_risk | blocked | done (owner ruling 2026-12-01).';

-- The calendar and the Overdue flag read live projects by due date within a Space.
create index if not exists space_plans_due_idx
  on public.space_plans (space_id, due_on)
  where archived_at is null and due_on is not null;

-- Every open or won deal in a Space gets its project.
insert into public.space_plans
  (space_id, title, stage, target_kind, links, deal_id, contact_id, owner_profile_id, created_by)
select
  d.space_id,
  left(
    case
      when nullif(btrim(regexp_replace(coalesce(d.contact_name, ''), '\s+', ' ', 'g')), '') is not null
       and nullif(btrim(regexp_replace(coalesce(d.title, ''), '\s+', ' ', 'g')), '') is not null
       and lower(btrim(regexp_replace(d.contact_name, '\s+', ' ', 'g')))
           <> lower(btrim(regexp_replace(d.title, '\s+', ' ', 'g')))
        then btrim(regexp_replace(d.contact_name, '\s+', ' ', 'g')) || ': ' || btrim(regexp_replace(d.title, '\s+', ' ', 'g'))
      else coalesce(
        nullif(btrim(regexp_replace(coalesce(d.contact_name, ''), '\s+', ' ', 'g')), ''),
        nullif(btrim(regexp_replace(coalesce(d.title, ''), '\s+', ' ', 'g')), ''),
        'Client Plan')
    end,
    200),
  'client_setup',
  'client',
  jsonb_build_array(jsonb_build_object(
    'url', 'https://frequencylocal.com/admin/crm/pipeline/' || d.id::text,
    'label', 'The deal on the Pipeline')),
  d.id,
  d.contact_id,
  d.owner_id,
  coalesce(d.created_by, d.owner_id)
from public.crm_deals d
where d.space_id is not null
  and d.status in ('open', 'won')
  and not exists (
    select 1 from public.space_plans p
    where p.deal_id = d.id and p.archived_at is null)
on conflict do nothing;
