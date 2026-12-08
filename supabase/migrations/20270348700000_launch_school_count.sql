-- LAUNCH SCHOOL: the public "businesses launched" count (owner 2026-12-07).
--
-- A business counts once its owner has finished Launch 101 (the Journey with slug 'launch-101', finished in
-- journey_enrollments.completed_at or a journey_completions row) AND that owner's launch is done
-- (space_launch.completed_at, set by the /launch flow, never cancelled). One per Space.
--
-- SECURITY DEFINER so a signed-out page can read the NUMBER and nothing else: no ids, names or dates leave.
-- Additive and idempotent: create or replace, grant again.

create or replace function public.public_launch_school_count()
returns bigint
language sql stable security definer
set search_path = public
as $$
  with plan as (
    select id from journey_plans where slug = 'launch-101' limit 1
  ),
  grads as (
    select e.profile_id from journey_enrollments e join plan on e.plan_id = plan.id where e.completed_at is not null
    union
    select c.profile_id from journey_completions c join plan on c.journey_id = plan.id
  )
  select count(distinct coalesce(sl.space_id, sl.id))::bigint
  from space_launch sl
  join grads g on g.profile_id = sl.owner_id
  where sl.completed_at is not null
    and sl.cancelled_at is null;
$$;

grant execute on function public.public_launch_school_count() to anon, authenticated;
