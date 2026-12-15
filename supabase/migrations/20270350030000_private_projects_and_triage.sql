-- PRIVATE PROJECTS AND TRIAGE (Projects redesign build brief, owner 2026-12-15, step 1 of 8).
--
-- One early migration so the register-and-apply step happens once. It carries everything the
-- later steps (Triage tab, roles, the Collaborator seat) need from the database. No code reads
-- the two new columns yet.
--
--   1. public.space_plans.visibility: 'team' (default) or 'private'.
--   2. public.space_plans.accepted_at: a Feature request with no accepted_at is waiting in Triage.
--      Every Feature request that exists when this runs is marked accepted at its created_at, so
--      nothing already in use drops into Triage.
--   3. WHO MAY READ A PROJECT changes. Until now space_plans read through
--      private.can_write_space_content(space_id): any Editor read everything and a Viewer read
--      nothing. The owner's ruling:
--        * a Space Admin (the Space owner, or an active 'admin' seat) reads every project;
--        * an Editor (active 'editor' or 'moderator' seat) reads Team projects, plus the Private
--          ones they are on;
--        * a Collaborator (the 'viewer' seat, unused until now) reads only projects they are on.
--      "On a project" means its owner (owner_profile_id) or a row in space_plan_members.
--      Kept exactly as today: an accepted co-host Space (private.plan_is_shared_with_me) and
--      network staff (web role admin or janitor).
--   4. THE SAME RULE ON WHAT HANGS OFF A PROJECT: to-dos (crm_tasks), comments, activity, the
--      collaborator list, shares, the project's calendar entries and its realtime thread. A hidden
--      project whose to-dos still show is a leak.
--   5. WRITES follow the read. Nobody writes to a project they cannot read: the existing helper
--      private.can_write_plan_host now also asks "can the caller read it", so every policy that
--      calls it tightens with no rewrite. A Collaborator's writes match the design's roles table,
--      all only on projects they are on: add a to-do, tick, edit or hand over a to-do that is
--      theirs (assigned to them or made by them), and comment. They do not create, edit or delete
--      projects, delete to-dos, or change who is on a project.
--
-- NO POLICY BODY READS ANOTHER RLS TABLE. Every cross-table question goes through a SECURITY
-- DEFINER helper in `private`, the shape 20270345007300 introduced to end the 42P17 recursion
-- between space_plans and space_plan_shares. space_plans' own policies call
-- private.can_read_plan_row with the row's columns, never a helper that selects from space_plans:
-- an INSERT ... RETURNING checks the read policy on a row a STABLE function cannot see yet.
--
-- WHAT DOES NOT CHANGE TODAY IN PRODUCTION: every project is 'team', no seat is 'viewer' and
-- there is no Feature request, so every person reads and writes exactly what they did before.
--
-- Additive and idempotent. APPLY AFTER MERGE, never before (docs/DATABASE.md).
--
-- ROLLBACK: restore the policy and function bodies from 20270345007300 (space_plans,
--   can_write_plan_host), 20270206000000 (crm_tasks), 20270345009400 / 20270345009410 (comments,
--   activity), 20270346710000 (members), 20270346560000 (calendar entries, can_write_entry),
--   20270346460000 (can_read_thread_topic), then:
--   drop function if exists private.can_read_plan(uuid, uuid);
--   drop function if exists private.can_read_plan_row(uuid, uuid, text, uuid);
--   drop index if exists public.space_plans_triage_idx;
--   alter table public.space_plans drop constraint if exists space_plans_visibility_check;
--   alter table public.space_plans drop column if exists visibility, drop column if exists accepted_at;

-- ── 1. Visibility ────────────────────────────────────────────────────────────────────────────────
alter table public.space_plans
  add column if not exists visibility text not null default 'team';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.space_plans'::regclass and conname = 'space_plans_visibility_check'
  ) then
    alter table public.space_plans
      add constraint space_plans_visibility_check check (visibility in ('team', 'private'));
  end if;
end $$;

comment on column public.space_plans.visibility is
  'team (default): the Space''s Admins and Editors read it. private: only its owner, its collaborators (space_plan_members) and Space Admins. Enforced by private.can_read_plan_row (20270350030000).';

-- ── 2. Triage ────────────────────────────────────────────────────────────────────────────────────
-- The backfill runs ONLY in the same pass that adds the column. Run a second time, it would accept
-- every request then waiting in Triage, so it sits inside the "column is missing" branch.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'space_plans' and column_name = 'accepted_at'
  ) then
    alter table public.space_plans add column accepted_at timestamptz;
    update public.space_plans set accepted_at = created_at where target_kind = 'feature';
  end if;
end $$;

comment on column public.space_plans.accepted_at is
  'When a Feature request left Triage. A row with target_kind = ''feature'' and no accepted_at is waiting in Triage and stays out of every other view. Other project types leave it null.';

create index if not exists space_plans_triage_idx
  on public.space_plans (space_id, created_at)
  where target_kind = 'feature' and accepted_at is null;

-- ── 3. The read rule, in one place ───────────────────────────────────────────────────────────────

-- Takes the project's own columns, so space_plans' policies can call it without any function
-- selecting from space_plans (see the header). It reads space_members, spaces and
-- space_plan_members with RLS bypassed, and answers only about the caller's own permission.
create or replace function private.can_read_plan_row(
  p_space_id uuid,
  p_plan_id uuid,
  p_visibility text,
  p_owner_profile_id uuid
)
returns boolean
language sql
stable
security definer
set search_path to 'public', 'private', 'pg_temp'
as $$
  select
    -- A Space Admin reads every project, Private ones included.
    private.is_space_admin(p_space_id)
    -- Network staff keep exactly what they have today wherever they can already write.
    or (private.can_write_space_content(p_space_id)
        and private.get_my_web_role() in ('admin', 'janitor'))
    -- An Editor reads the Team's projects.
    or (p_visibility = 'team' and private.can_write_space_content(p_space_id))
    -- Anyone with an active seat (Editor or Collaborator) reads the projects they are on.
    or (private.is_space_member(p_space_id)
        and (p_owner_profile_id = private.get_my_profile_id()
             or exists (
               select 1 from public.space_plan_members m
               where m.plan_id = p_plan_id
                 and m.profile_id = private.get_my_profile_id())));
$$;

comment on function private.can_read_plan_row(uuid, uuid, text, uuid) is
  'The one read rule for a Space project (20270350030000): Space Admins read all; Editors read Team projects plus Private ones they are on; a Collaborator (viewer seat) reads only projects they are on. SECURITY DEFINER and fed the row''s own columns, so space_plans RLS never re-enters itself.';

-- For every OTHER table: may the caller read this project, as a member of its host Space?
-- p_space_id, when given, must also be the project's Space (the can_write_entry shape).
-- A boolean, never the row, and a missing project is a refusal (see 20270345007300).
create or replace function private.can_read_plan(p_plan_id uuid, p_space_id uuid default null)
returns boolean
language sql
stable
security definer
set search_path to 'public', 'private', 'pg_temp'
as $$
  select exists (
    select 1
    from public.space_plans p
    where p.id = p_plan_id
      and (p_space_id is null or p.space_id = p_space_id)
      and private.can_read_plan_row(p.space_id, p.id, p.visibility, p.owner_profile_id)
  );
$$;

comment on function private.can_read_plan(uuid, uuid) is
  'SECURITY DEFINER: may the caller read this project through its host Space (private.can_read_plan_row)? Used by the RLS of everything that hangs off a project, so a hidden project hides its to-dos, comments, activity, collaborators and calendar entries too.';

-- The existing write helper now refuses a project the caller cannot read. Same name and
-- signature, so the members and shares policies and the comment and activity write arms that
-- call it all tighten without being rewritten.
create or replace function private.can_write_plan_host(p_plan_id uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public', 'private', 'pg_temp'
as $$
  select exists (
    select 1
    from public.space_plans p
    where p.id = p_plan_id
      and private.can_write_space_content(p.space_id)
      and private.can_read_plan_row(p.space_id, p.id, p.visibility, p.owner_profile_id)
  );
$$;

comment on function private.can_write_plan_host(uuid) is
  'SECURITY DEFINER: may the caller write this project as its host team? An Admin or Editor of the host Space who can also read the project (20270350030000: an Editor cannot write a Private project they are not on). Boolean, and a missing project is a refusal (20270345007300).';

-- The two read helpers keep Postgres' default EXECUTE on purpose, so no revoke names them.
-- crm_tasks is selectable by anon today and its policy returns no rows; Postgres checks EXECUTE on
-- every function a policy names, so closing these to anon would turn that empty answer into a
-- permission error. Signed out, both return false: they answer only about the caller.
-- can_write_plan_host stays closed to anon, as 20270345007300 left it.
revoke all on function private.can_write_plan_host(uuid) from public, anon;
grant execute on function private.can_read_plan_row(uuid, uuid, text, uuid) to anon, authenticated;
grant execute on function private.can_read_plan(uuid, uuid) to anon, authenticated;
grant execute on function private.can_write_plan_host(uuid) to authenticated;

-- ── 4. space_plans ───────────────────────────────────────────────────────────────────────────────
drop policy if exists space_plans_space_read on public.space_plans;
create policy space_plans_space_read on public.space_plans
  for select using (
    private.can_read_plan_row(space_id, id, visibility, owner_profile_id)
    or private.get_my_web_role() in ('admin', 'janitor')
    or private.plan_is_shared_with_me(id)
  );

-- An Admin or Editor starts a project. An Editor's Private project must be their own, or they
-- could not read back the row they just made.
drop policy if exists space_plans_space_insert on public.space_plans;
create policy space_plans_space_insert on public.space_plans
  for insert with check (
    private.can_write_space_content(space_id)
    and private.can_read_plan_row(space_id, id, visibility, owner_profile_id)
  );

-- The WITH CHECK repeats the read: nobody can turn a project Private in a way that hides it from
-- themselves, or hand a Private project to someone else and keep writing it.
drop policy if exists space_plans_space_update on public.space_plans;
create policy space_plans_space_update on public.space_plans
  for update
  using (
    (private.can_write_space_content(space_id)
      and private.can_read_plan_row(space_id, id, visibility, owner_profile_id))
    or private.plan_is_shared_with_me(id)
  )
  with check (
    (private.can_write_space_content(space_id)
      and private.can_read_plan_row(space_id, id, visibility, owner_profile_id))
    or private.plan_is_shared_with_me(id)
  );

drop policy if exists space_plans_space_delete on public.space_plans;
create policy space_plans_space_delete on public.space_plans
  for delete using (
    private.can_write_space_content(space_id)
    and private.can_read_plan_row(space_id, id, visibility, owner_profile_id)
  );

-- ── 5. To-dos (crm_tasks) ────────────────────────────────────────────────────────────────────────
-- A to-do on a project follows its project. A loose to-do (no project) keeps today's rule, plus
-- one arm so a Collaborator can see and tick a loose to-do that is assigned to them.
drop policy if exists crm_tasks_space_read on public.crm_tasks;
create policy crm_tasks_space_read on public.crm_tasks
  for select using (
    (plan_id is not null and private.can_read_plan(plan_id, space_id))
    or (plan_id is null and (
          private.can_write_space_content(space_id)
          or (assignee_profile_id = private.get_my_profile_id()
              and private.is_space_member(space_id))))
    or private.get_my_web_role() in ('admin', 'janitor')
  );

-- Admins and Editors add to-dos anywhere they can read. A Collaborator adds one only on a project
-- they are on (the design's roles table: "their own, and new ones on their projects").
drop policy if exists crm_tasks_space_insert on public.crm_tasks;
create policy crm_tasks_space_insert on public.crm_tasks
  for insert with check (
    (plan_id is not null and private.can_read_plan(plan_id, space_id))
    or (plan_id is null and private.can_write_space_content(space_id))
  );

-- Deleting a to-do stays with Admins and Editors.
drop policy if exists crm_tasks_space_delete on public.crm_tasks;
create policy crm_tasks_space_delete on public.crm_tasks
  for delete using (
    private.can_write_space_content(space_id)
    and (plan_id is null or private.can_read_plan(plan_id, space_id))
  );

-- Admins and Editors change any to-do they can read. A Collaborator ticks, edits and hands over
-- THEIR OWN: one assigned to them or one they made. The WITH CHECK keeps the changed row inside
-- the Space and on a project the caller can read, so a hand-over cannot move a to-do out of sight.
drop policy if exists crm_tasks_space_update on public.crm_tasks;
create policy crm_tasks_space_update on public.crm_tasks
  for update
  using (
    (plan_id is null or private.can_read_plan(plan_id, space_id))
    and (
      private.can_write_space_content(space_id)
      or (private.is_space_member(space_id)
          and (assignee_profile_id = private.get_my_profile_id()
               or created_by = private.get_my_profile_id()))
    )
  )
  with check (
    (plan_id is null or private.can_read_plan(plan_id, space_id))
    and (private.can_write_space_content(space_id) or private.is_space_member(space_id))
  );

-- ── 6. Calendar entries that belong to a project ─────────────────────────────────────────────────
-- An entry tied to a project (plan_id) is hidden with it. can_write_entry gains the same clause,
-- so comment and activity threads on such an entry follow too. Entries with no project, and the
-- only_me rule, are untouched.
create or replace function private.can_write_entry(p_entry_id uuid, p_space_id uuid default null)
returns boolean
language sql
stable
security definer
set search_path to 'public', 'private', 'pg_temp'
as $$
  select exists (
    select 1
    from public.space_calendar_entries e
    where e.id = p_entry_id
      and (p_space_id is null or e.space_id = p_space_id)
      and private.can_write_space_content(e.space_id)
      and (e.visibility <> 'only_me' or e.created_by = private.get_my_profile_id())
      and (e.plan_id is null or private.can_read_plan(e.plan_id))
  );
$$;

drop policy if exists space_calendar_entries_space_read on public.space_calendar_entries;
create policy space_calendar_entries_space_read on public.space_calendar_entries
  for select using (
    case
      when visibility = 'only_me' then created_by = private.get_my_profile_id()
      else (
        (private.can_write_space_content(space_id)
          and (plan_id is null or private.can_read_plan(plan_id)))
        or private.get_my_web_role() in ('admin', 'janitor')
      )
    end
  );

drop policy if exists space_calendar_entries_space_insert on public.space_calendar_entries;
create policy space_calendar_entries_space_insert on public.space_calendar_entries
  for insert with check (
    private.can_write_space_content(space_id)
    and (visibility <> 'only_me' or created_by = private.get_my_profile_id())
    and (plan_id is null or private.can_read_plan(plan_id))
  );

drop policy if exists space_calendar_entries_space_update on public.space_calendar_entries;
create policy space_calendar_entries_space_update on public.space_calendar_entries
  for update
  using (
    private.can_write_space_content(space_id)
    and (visibility <> 'only_me' or created_by = private.get_my_profile_id())
    and (plan_id is null or private.can_read_plan(plan_id))
  )
  with check (
    private.can_write_space_content(space_id)
    and (visibility <> 'only_me' or created_by = private.get_my_profile_id())
    and (plan_id is null or private.can_read_plan(plan_id))
  );

drop policy if exists space_calendar_entries_space_delete on public.space_calendar_entries;
create policy space_calendar_entries_space_delete on public.space_calendar_entries
  for delete using (
    private.can_write_space_content(space_id)
    and (visibility <> 'only_me' or created_by = private.get_my_profile_id())
    and (plan_id is null or private.can_read_plan(plan_id))
  );

-- ── 7. Comments ──────────────────────────────────────────────────────────────────────────────────
drop policy if exists space_plan_comments_read on public.space_plan_comments;
create policy space_plan_comments_read on public.space_plan_comments
  for select using (
    (plan_id is not null
      and (private.can_read_plan(plan_id) or private.plan_is_shared_with_me(plan_id)))
    or (entry_id is not null and private.can_write_entry(entry_id))
    or private.get_my_web_role() in ('admin', 'janitor')
  );

-- The author's Space (space_id) must be one they can write, as before, OR the project's own Space
-- when they can read the project there. The second arm is the Collaborator's comment.
drop policy if exists space_plan_comments_insert on public.space_plan_comments;
create policy space_plan_comments_insert on public.space_plan_comments
  for insert with check (
    (
      (plan_id is not null
        and (private.can_read_plan(plan_id) or private.plan_is_shared_with_me(plan_id)))
      or (entry_id is not null and private.can_write_entry(entry_id, space_id))
    )
    and (
      private.can_write_space_content(space_id)
      or (plan_id is not null and private.can_read_plan(plan_id, space_id))
    )
    and author_profile_id = private.get_my_profile_id()
    and removed_at is null
    and removed_by is null
  );

-- ── 8. Activity ──────────────────────────────────────────────────────────────────────────────────
drop policy if exists space_plan_activity_read on public.space_plan_activity;
create policy space_plan_activity_read on public.space_plan_activity
  for select using (
    (plan_id is not null
      and (private.can_read_plan(plan_id) or private.plan_is_shared_with_me(plan_id)))
    or (entry_id is not null and private.can_write_entry(entry_id))
    or private.get_my_web_role() in ('admin', 'janitor')
  );

drop policy if exists space_plan_activity_insert on public.space_plan_activity;
create policy space_plan_activity_insert on public.space_plan_activity
  for insert with check (
    (
      (plan_id is not null
        and (private.can_read_plan(plan_id) or private.plan_is_shared_with_me(plan_id)))
      or (entry_id is not null and private.can_write_entry(entry_id, actor_space_id))
    )
    and (
      private.can_write_space_content(actor_space_id)
      or (plan_id is not null and private.can_read_plan(plan_id, actor_space_id))
    )
    and actor_profile_id = private.get_my_profile_id()
  );

-- ── 9. Collaborators ─────────────────────────────────────────────────────────────────────────────
-- Everyone who can read a project reads who is on it. Adding and removing stays with the host
-- team through can_write_plan_host (tightened above), so those two policies are not rewritten.
-- space_plan_shares needs no rewrite either: every host arm there is can_write_plan_host.
drop policy if exists space_plan_members_read on public.space_plan_members;
create policy space_plan_members_read on public.space_plan_members
  for select using (
    private.can_read_plan(plan_id)
    or private.plan_is_shared_with_me(plan_id)
    or private.get_my_web_role() in ('admin', 'janitor')
  );

-- ── 10. The project's realtime thread ────────────────────────────────────────────────────────────
-- Body copied from 20270346460000_hub_item_threads.sql. The only change is the 'plan' arm, which
-- asked can_write_plan_host and now asks can_read_plan, so a Collaborator on the project hears
-- its thread and an Editor off a Private project does not.
create or replace function private.can_read_thread_topic(p_topic text)
returns boolean
language plpgsql
stable
security definer
set search_path to 'public', 'private', 'pg_temp'
as $$
declare
  v_parts text[];
  v_type text;
  v_id uuid;
begin
  if p_topic is null or p_topic not like 'thread:%' then
    return false;
  end if;
  v_parts := string_to_array(p_topic, ':');
  if array_length(v_parts, 1) <> 3 then
    return false;
  end if;
  v_type := v_parts[2];
  begin
    v_id := v_parts[3]::uuid;
  exception when others then
    return false;
  end;
  if v_type = 'plan' then
    return private.can_read_plan(v_id) or private.plan_is_shared_with_me(v_id);
  elsif v_type in ('event', 'deal', 'contact') then
    return (
      case v_type
        when 'event'   then exists (select 1 from public.events e where e.id = v_id and (private.can_write_space_content(e.space_id) or (e.host_space_id is not null and private.can_write_space_content(e.host_space_id))))
        when 'deal'    then exists (select 1 from public.crm_deals d where d.id = v_id and private.can_write_space_content(d.space_id))
        when 'contact' then exists (select 1 from public.contacts c where c.id = v_id and private.can_write_space_content(c.space_id))
        else false
      end
    );
  end if;
  return false;
end;
$$;
