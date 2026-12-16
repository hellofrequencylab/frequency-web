-- THE PROJECT LIST CHECKS YOUR ACCESS ONCE PER READ, NOT ONCE PER PROJECT (LIVE-4099, owner 2026-12-16).
--
-- 20270350030000 put "who reads a project" in private.can_read_plan_row and the read policy on
-- space_plans called it with each row's columns. A function fed row columns cannot be planned once,
-- so Postgres ran it (and the four helpers inside it) for every row: about 5 ms each, 1.2 to 1.5 s
-- to list the 334 live projects of the root Space, on every load of Projects and the Space calendar
-- (measured in production by the LIVE-4064 slow-read log and by EXPLAIN ANALYZE).
--
-- This keeps the rule and changes how it is asked. Three helpers answer "which Spaces am I in, which
-- projects am I on, which projects are shared with a Space I write" as arrays, with no row argument,
-- so each runs once per statement as an InitPlan and every row is then a plain array test.
--
-- THE SAME ROWS. Term by term against the old policy:
--   staff (web role admin or janitor) read every project        -> first arm, unchanged.
--   private.is_space_admin(space_id)                            -> space_id in my 'admin' Spaces.
--   can_write_space_content(space_id) and staff                 -> inside the staff arm.
--   visibility = 'team' and can_write_space_content(space_id)   -> space_id in my 'write' Spaces
--                                                                  (its staff-only branches sit in the staff arm).
--   is_space_member(space_id) and (owner or on the project)     -> space_id in my 'seat' Spaces and the same two tests.
--   plan_is_shared_with_me(id)                                  -> id in the projects shared with a Space I write.
-- supabase/tests/space_plans_read_checks_once.test.sql proves it seat by seat against
-- private.can_read_plan_row, which is unchanged and still guards writes and every table that hangs
-- off a project. A later change to that rule must change this policy too; the test fails if they part.
--
-- Additive and idempotent (create or replace, alter policy). Rollback: re-run the
-- space_plans_space_read block of 20270350030000.

create or replace function private.my_space_ids(p_level text)
returns uuid[]
language sql
stable
security definer
set search_path to 'public', 'private', 'pg_temp'
as $$
  select coalesce(array_agg(x.id), '{}'::uuid[])
  from (
    select s.id
    from public.spaces s
    where p_level in ('admin', 'write', 'seat')
      and s.owner_profile_id = (select private.get_my_profile_id())
    union
    select m.space_id
    from public.space_members m
    where m.profile_id = (select private.get_my_profile_id())
      and m.status = 'active'
      and case p_level
            when 'admin' then m.role = 'admin'
            when 'write' then m.role in ('editor', 'moderator', 'admin')
            when 'seat' then true
            else false
          end
  ) x;
$$;

create or replace function private.my_plan_seat_ids()
returns uuid[]
language sql
stable
security definer
set search_path to 'public', 'private', 'pg_temp'
as $$
  select coalesce(array_agg(m.plan_id), '{}'::uuid[])
  from public.space_plan_members m
  where m.profile_id = (select private.get_my_profile_id());
$$;

create or replace function private.my_shared_plan_ids()
returns uuid[]
language sql
stable
security definer
set search_path to 'public', 'private', 'pg_temp'
as $$
  select coalesce(array_agg(s.plan_id), '{}'::uuid[])
  from public.space_plan_shares s
  where s.status = 'accepted'
    and s.guest_space_id = any (private.my_space_ids('write'));
$$;

-- Like the two read helpers of 20270350030000, these keep Postgres' default EXECUTE on purpose: the
-- policy runs as whoever reads the table, anon included, so no revoke names them.
grant execute on function private.my_space_ids(text) to anon, authenticated;
grant execute on function private.my_plan_seat_ids() to anon, authenticated;
grant execute on function private.my_shared_plan_ids() to anon, authenticated;

alter policy space_plans_space_read on public.space_plans
  using (
    (select private.get_my_web_role()) in ('admin', 'janitor')
    or space_id = any ((select private.my_space_ids('admin'))::uuid[])
    or (visibility = 'team' and space_id = any ((select private.my_space_ids('write'))::uuid[]))
    or (space_id = any ((select private.my_space_ids('seat'))::uuid[])
        and (owner_profile_id = (select private.get_my_profile_id())
             or id = any ((select private.my_plan_seat_ids())::uuid[])))
    or id = any ((select private.my_shared_plan_ids())::uuid[])
  );
