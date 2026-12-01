-- COLLABORATORS ON A PROJECT (SCAN-1411, ADR-2001).
--
-- A project (space_plans) had one owner (owner_profile_id) and to-dos with one assignee each, but no
-- way to say "these people are working this project" without handing each of them a to-do. This is
-- that list: one row per person on a project. Additive + idempotent; nothing here is member-visible
-- copy.
--
-- WHO MAY READ AND WRITE: the same two SECURITY DEFINER helpers space_plan_comments uses
-- (private.can_write_plan_host, private.plan_is_shared_with_me, 20270345007300), so no policy body
-- reads another RLS table directly. The host team reads and writes; an accepted guest Space reads.
--
-- APPLY AFTER MERGE, never before (docs/DATABASE.md). The code reads this table fail-safe, so the
-- deploy that lands first shows no collaborators until it is applied.
--
-- ROLLBACK:
--   drop table if exists public.space_plan_members;

create table if not exists public.space_plan_members (
  plan_id     uuid not null references public.space_plans(id) on delete cascade,
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  added_by    uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  primary key (plan_id, profile_id)
);

comment on table public.space_plan_members is
  'The collaborators on a Space project (space_plans), one row per person (SCAN-1411, ADR-2001). The owner stays on space_plans.owner_profile_id. Read by the host team and an accepted guest, written by the host team, through the 20270345007300 helpers.';

create index if not exists space_plan_members_profile_idx on public.space_plan_members (profile_id);
create index if not exists space_plan_members_added_by_idx on public.space_plan_members (added_by) where added_by is not null;

alter table public.space_plan_members enable row level security;

drop policy if exists space_plan_members_read on public.space_plan_members;
create policy space_plan_members_read on public.space_plan_members
  for select using (
    private.can_write_plan_host(plan_id)
    or private.plan_is_shared_with_me(plan_id)
    or private.get_my_web_role() in ('admin', 'janitor')
  );

drop policy if exists space_plan_members_insert on public.space_plan_members;
create policy space_plan_members_insert on public.space_plan_members
  for insert with check (
    private.can_write_plan_host(plan_id)
    and added_by = private.get_my_profile_id()
  );

drop policy if exists space_plan_members_delete on public.space_plan_members;
create policy space_plan_members_delete on public.space_plan_members
  for delete using (private.can_write_plan_host(plan_id));

revoke all on table public.space_plan_members from anon;
