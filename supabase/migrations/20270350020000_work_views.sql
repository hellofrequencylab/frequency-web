-- SAVED VIEWS, PRIORITY AND LABELS (projects and calendar overhaul, owner 2026-12-15).
--
-- Three additive pieces the one view bar needs, in one migration so the gate runs once:
--
--   1. public.space_work_views: a saved view of a Space's work. A name, the screen it belongs to
--      (projects, todos, calendar, mywork), and the view bar's own choices (layout, group, filter,
--      sort) as jsonb. A view is its maker's own until they share it with the Space's team.
--   2. public.crm_tasks.priority: low, medium, high or urgent. Null means nobody set one.
--   3. public.space_plans.labels and public.crm_tasks.labels: a short list of plain text labels.
--      Fixed fields plus Labels was the owner's call; there is no custom field builder.
--
-- WHO MAY READ AND WRITE A SAVED VIEW: the Space's team, through the same SECURITY DEFINER helper
-- the to-dos and projects use (private.can_write_space_content), so no policy body reads another
-- RLS table directly. A teammate reads their own views and the shared ones, makes views as
-- themselves, and changes or removes only their own. Sharing a view is its maker's choice.
--
-- The two new columns ride the tables' existing policies (20270206000000 for crm_tasks); nothing
-- about who can read or write a to-do or a project changes here.
--
-- Additive and idempotent. APPLY AFTER MERGE, never before (docs/DATABASE.md). No code reads any
-- of this yet; the screens that do land after it is applied.
--
-- ROLLBACK:
--   drop table if exists public.space_work_views;
--   alter table public.crm_tasks drop constraint if exists crm_tasks_priority_check;
--   alter table public.crm_tasks drop column if exists priority, drop column if exists labels;
--   alter table public.space_plans drop column if exists labels;

-- ── 1. Saved views ───────────────────────────────────────────────────────────────────────────────
create table if not exists public.space_work_views (
  id                uuid primary key default gen_random_uuid(),
  space_id          uuid not null references public.spaces(id) on delete cascade,
  owner_profile_id  uuid not null references public.profiles(id) on delete cascade,
  screen            text not null,
  name              text not null,
  config            jsonb not null default '{}'::jsonb,
  shared            boolean not null default false,
  position          integer not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint space_work_views_screen_check check (screen in ('projects', 'todos', 'calendar', 'mywork')),
  constraint space_work_views_name_check check (char_length(btrim(name)) between 1 and 60),
  constraint space_work_views_config_check check (jsonb_typeof(config) = 'object' and pg_column_size(config) <= 4096)
);

comment on table public.space_work_views is
  'A saved view of a Space''s work (projects and calendar overhaul, 2026-12-15): the view bar''s layout, group, filter and sort for one screen, under a name. Its maker''s own until shared with the Space team. Read and written by the team through private.can_write_space_content.';

create index if not exists space_work_views_space_screen_idx on public.space_work_views (space_id, screen, position);
create index if not exists space_work_views_owner_idx on public.space_work_views (owner_profile_id);

alter table public.space_work_views enable row level security;

drop policy if exists space_work_views_read on public.space_work_views;
create policy space_work_views_read on public.space_work_views
  for select using (
    (
      private.can_write_space_content(space_id)
      and (shared or owner_profile_id = private.get_my_profile_id())
    )
    or private.get_my_web_role() in ('admin', 'janitor')
  );

drop policy if exists space_work_views_insert on public.space_work_views;
create policy space_work_views_insert on public.space_work_views
  for insert with check (
    private.can_write_space_content(space_id)
    and owner_profile_id = private.get_my_profile_id()
  );

drop policy if exists space_work_views_update on public.space_work_views;
create policy space_work_views_update on public.space_work_views
  for update
  using (
    private.can_write_space_content(space_id)
    and owner_profile_id = private.get_my_profile_id()
  )
  with check (
    private.can_write_space_content(space_id)
    and owner_profile_id = private.get_my_profile_id()
  );

drop policy if exists space_work_views_delete on public.space_work_views;
create policy space_work_views_delete on public.space_work_views
  for delete using (
    private.can_write_space_content(space_id)
    and owner_profile_id = private.get_my_profile_id()
  );

revoke all on table public.space_work_views from anon;

-- ── 2. A to-do's priority ────────────────────────────────────────────────────────────────────────
alter table public.crm_tasks add column if not exists priority text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'crm_tasks_priority_check' and conrelid = 'public.crm_tasks'::regclass) then
    alter table public.crm_tasks
      add constraint crm_tasks_priority_check check (priority is null or priority in ('low', 'medium', 'high', 'urgent'));
  end if;
end $$;

comment on column public.crm_tasks.priority is
  'How pressing the to-do is: low, medium, high or urgent. Null when nobody set one (2026-12-15).';

-- ── 3. Labels on projects and to-dos ─────────────────────────────────────────────────────────────
alter table public.crm_tasks add column if not exists labels text[] not null default '{}'::text[];
alter table public.space_plans add column if not exists labels text[] not null default '{}'::text[];

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'crm_tasks_labels_check' and conrelid = 'public.crm_tasks'::regclass) then
    alter table public.crm_tasks add constraint crm_tasks_labels_check check (cardinality(labels) <= 12);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'space_plans_labels_check' and conrelid = 'public.space_plans'::regclass) then
    alter table public.space_plans add constraint space_plans_labels_check check (cardinality(labels) <= 12);
  end if;
end $$;

comment on column public.crm_tasks.labels is 'Plain text labels on a to-do, at most 12 (2026-12-15).';
comment on column public.space_plans.labels is 'Plain text labels on a project, at most 12 (2026-12-15).';
