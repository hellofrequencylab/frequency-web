-- LIVE-3843 (owner 2026-12-14, team onboarding): a teammate's practice sandbox Space (spaces.is_sandbox,
-- migration 20270349990000) is never public and never counted. Two holes let one show anyway:
--   1. Every public event, organizer and calendar reader trusts the Space wall (visibility 'network' and
--      status 'active'), and nothing stopped a sandbox from being switched to 'network'. A CHECK now does.
--   2. The public Circle readers and the active Circle count never look at the Circle's Space, so a listed
--      Circle made inside a sandbox showed on /discover, in the sitemap and in the count. They now skip it.
-- The Launch School graduate counter skips a sandbox launch too. Additive and idempotent: one CHECK (valid
-- today, no Space is a sandbox yet) and CREATE OR REPLACE of six functions with the same signatures,
-- grants and bodies as production plus one predicate. RLS unchanged. House style: no em or en dashes.

begin;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'spaces_sandbox_never_network'
                 and conrelid = 'public.spaces'::regclass) then
    alter table public.spaces
      add constraint spaces_sandbox_never_network check (not is_sandbox or visibility <> 'network');
  end if;
end $$;

comment on constraint spaces_sandbox_never_network on public.spaces is
  'A practice sandbox can never join the network, so every public reader that checks the Space wall leaves it out.';

create or replace function public.public_circles(_limit integer default 50)
 returns table(id uuid, slug text, name text, about text, type text, member_count integer, status text, city text, channel_name text, channel_slug text)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select c.id, c.slug, c.name, c.about, c.type::text, c.member_count,
         c.status::text, c.city, tc.name, tc.slug
  from   circles c
  left join topical_channels tc on tc.id = c.topical_channel_id
  where  c.status in ('forming', 'active')
    and  not c.unlisted
    and  not exists (select 1 from spaces s where s.id = c.space_id and s.is_sandbox)
  order by c.member_count desc, c.created_at asc
  limit  greatest(1, least(_limit, 200));
$function$;

create or replace function public.public_circles_page(_limit integer default 200, _offset integer default 0)
 returns table(id uuid, slug text, name text, about text, type text, member_count integer, status text, city text, channel_name text, channel_slug text)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select c.id, c.slug, c.name, c.about, c.type::text, c.member_count,
         c.status::text, c.city, tc.name, tc.slug
  from   circles c
  left join topical_channels tc on tc.id = c.topical_channel_id
  where  c.status in ('forming', 'active')
    and  not c.unlisted
    and  not exists (select 1 from spaces s where s.id = c.space_id and s.is_sandbox)
  order by c.member_count desc, c.created_at asc, c.id asc
  limit  greatest(1, least(coalesce(_limit, 200), 200))
  offset greatest(0, least(coalesce(_offset, 0), 100000));
$function$;

create or replace function public.public_circle_by_id(_id uuid)
 returns table(id uuid, slug text, name text, about text, type text, member_count integer, status text, city text, channel_name text, channel_slug text)
 language sql
 stable security definer
 set search_path to 'public', 'private', 'pg_temp'
as $function$
  select c.id, c.slug, c.name, c.about, c.type::text, c.member_count,
         c.status::text, c.city, tc.name, tc.slug
  from   circles c
  left join topical_channels tc on tc.id = c.topical_channel_id
  where  c.id = _id
    and  c.status in ('forming', 'active')
    and  private.can_see_circle(c.id, c.unlisted, c.access, c.space_id, c.host_id)
    and  not exists (select 1 from public.spaces s where s.id = c.space_id and s.is_sandbox)
  limit  1;
$function$;

create or replace function public.public_circle_by_slug(_slug text)
 returns table(id uuid, slug text, name text, about text, type text, member_count integer, status text, city text, channel_name text, channel_slug text)
 language sql
 stable security definer
 set search_path to 'public', 'private', 'pg_temp'
as $function$
  select c.id, c.slug, c.name, c.about, c.type::text, c.member_count,
         c.status::text, c.city, tc.name, tc.slug
  from   circles c
  left join topical_channels tc on tc.id = c.topical_channel_id
  where  c.slug = _slug
    and  c.status in ('forming', 'active')
    and  private.can_see_circle(c.id, c.unlisted, c.access, c.space_id, c.host_id)
    and  not exists (select 1 from public.spaces s where s.id = c.space_id and s.is_sandbox)
  limit  1;
$function$;

create or replace function public.public_active_circle_count()
 returns bigint
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select count(*)::bigint
  from   circles c
  where  c.status in ('forming', 'active')
    and  not c.unlisted
    and  not exists (select 1 from spaces s where s.id = c.space_id and s.is_sandbox);
$function$;

create or replace function public.public_launch_school_count()
 returns bigint
 language sql
 stable security definer
 set search_path to 'public'
as $function$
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
    and sl.cancelled_at is null
    and not exists (select 1 from spaces s where s.id = sl.space_id and s.is_sandbox);
$function$;

commit;
