-- Whoever runs a Circle reads its members-only posts. PROPOSAL: tested on a disposable local Postgres only.
--
-- WHY. A members-only post (visibility 'group') is read through get_my_circle_ids(), which lists the
-- Circles a person holds an active membership row in. Hosting does not write that row for every
-- Circle (a Circle handed over, a Space's Circle the team created for someone else, a Host who left
-- the roster), and a Space steward never needs one to run the Circle. So the person answerable for a
-- closed Circle could open its page and see no members-only post:
--   1. posts SELECT: the 'group' arm asks for a membership row and nothing else.
--   2. scoped_feed_for_viewer (the Circle page) and feed_for_viewer (the main feed with the open
--      feed switch off): the same arm.
--   3. private.holds_place_in_scope (20270402040000) already lets the Host past the restrictive
--      rule, but not a steward, so a steward's reactions and mentions reads were refused too.
--
-- THE RULE, in one place: private.runs_circle. True for
--   . the Circle's Host;
--   . the owner, or an active editor, moderator or admin seat, of the Space that owns the Circle,
--     while that Space is active. These are the seats private.can_write_space_content already lets
--     into the Circle and its management pages.
-- NOT included: platform staff (the root Space is nobody's to steward here), a viewer seat, an
-- inactive seat, a steward of a different Space, anyone on the strength of a paid tier or a Space
-- membership. A removed member, a non-member, another Circle's member and a second Space's member
-- are refused exactly as before.
--
-- Additive and idempotent: one new helper, one helper and two functions replaced with one more arm
-- each, one more arm in the posts SELECT policy. No table, column or grant is removed. Nobody loses a read.
--
-- NEEDS 20270402040000 and 20270402040100 first (it redefines holds_place_in_scope from the first
-- and both feed readers from the second).
--
-- ROLLBACK: re-run "posts: read by visibility (crew+ or public)" from 20270346028800;
--   re-run private.holds_place_in_scope from 20270402040000 and both feed functions from
--   20270402040100; drop function private.runs_circle(uuid).

begin;

create or replace function private.runs_circle(p_circle_id uuid)
returns boolean
language sql
stable security definer
set search_path to 'public', 'private', 'pg_temp'
as $$
  select exists (
    select 1 from public.circles c
    where c.id = p_circle_id
      and (
        c.host_id = private.get_my_profile_id()
        or exists (
          select 1 from public.spaces s
          where s.id = c.space_id
            and s.type <> 'root'
            and s.status::text = 'active'
            and (
              s.owner_profile_id = private.get_my_profile_id()
              or exists (
                select 1 from public.space_members m
                where m.space_id = s.id
                  and m.profile_id = private.get_my_profile_id()
                  and m.status = 'active'
                  and m.role in ('editor', 'moderator', 'admin')
              )
            )
        )
      )
  );
$$;
revoke all on function private.runs_circle(uuid) from public, anon, authenticated;
-- anon too: the posts SELECT policy is checked for signed-out visitors, and Postgres checks EXECUTE on
-- every function a policy names. For anon the answer is always false.
grant execute on function private.runs_circle(uuid) to anon, authenticated;

comment on function private.runs_circle(uuid) is
  'Does the caller run this Circle: its Host, or the owner or an active editor, moderator or admin seat of the active, non-root Space that owns it. Signed out is false. Platform staff are not included.';

-- The restrictive rule of 20270402040100 reads this helper. Same body as 20270402040000 with one
-- more way to hold a place: running the Circle.
create or replace function private.holds_place_in_scope(p_scope_id uuid)
returns boolean
language sql
stable security definer
set search_path to 'public', 'private', 'pg_temp'
as $$
  select not exists (
    select 1 from public.circles c
    where c.id = p_scope_id
      and c.access <> 'open'
      and c.host_id is distinct from private.get_my_profile_id()
      and not (c.id = any(coalesce(private.get_my_circle_ids(), '{}'::uuid[])))
      and not private.runs_circle(c.id)
  );
$$;
revoke all on function private.holds_place_in_scope(uuid) from public, anon, authenticated;
grant execute on function private.holds_place_in_scope(uuid) to anon, authenticated;

-- The direct read. Permissive, beside the existing visibility policy; the restrictive policy of
-- 20270402040100 still applies and now agrees.
-- One permissive SELECT policy on posts, by contract (consolidate_permissive_policies.test.sql): the
-- new arm goes INSIDE the existing policy. Copied from 20270346028800 with one change, marked by
-- runs_circle in the 'group' arm. ALTER keeps its roles and comment.
alter policy "posts: read by visibility (crew+ or public)" on public.posts
  using (
    (
      scope_space_id is null
      and (
        ((private.get_my_role() >= 'member'::community_role) and ((visibility = 'public'::post_visibility) or ((visibility = 'region'::post_visibility) and (scope_id = private.get_my_region_id())) or ((visibility = 'group'::post_visibility) and ((scope_id = any (private.get_my_circle_ids())) or private.runs_circle(scope_id))) or ((visibility = 'cluster'::post_visibility) and ((scope_id = any (private.get_my_circle_ids())) or (exists ( select 1 from circles c where ((c.id = posts.scope_id) and (((c.hub_id is not null) and (c.hub_id = any (private.get_my_hub_ids()))) or ((c.hub_id is null) and ((c.topical_channel_id = any (private.get_my_tuned_channel_ids())) or (exists ( select 1 from circle_channels cc where ((cc.circle_id = c.id) and (cc.topical_channel_id = any (private.get_my_tuned_channel_ids()))))))))))) or private.is_member_of_circle_space(scope_id)))))
        or (((select auth.uid()) is null) and (visibility = 'public'::post_visibility) and (parent_id is null))
      )
    )
    or (
      scope_space_id is not null
      and visibility = 'cluster'::post_visibility
      and private.can_read_space_wall(scope_space_id)
    )
  );

-- The two feed readers. Copied from 20270402040100 with ONE added arm each (marked).
create or replace function public.scoped_feed_for_viewer(_scope_ids uuid[], _sort text default 'relevant'::text, _limit integer default 30)
 returns table(id uuid, body text, post_type text, is_pinned boolean, created_at timestamp with time zone, media_urls text[], reaction_count integer, comment_count integer, engagement_score numeric, scope_id uuid, visibility text, author jsonb, reactions jsonb)
 language sql
 stable security definer
 set search_path to 'public', 'private', 'pg_temp'
as $$
  select p.id, p.body, p.post_type::text, p.is_pinned, p.created_at,
         p.media_urls, p.reaction_count, p.comment_count, p.engagement_score,
         p.scope_id, p.visibility::text,
         jsonb_build_object('id', a.id, 'display_name', a.display_name, 'handle', a.handle,
                            'avatar_url', a.avatar_url, 'community_role', a.community_role,
                            'membership_tier', a.membership_tier, 'is_system', a.is_system) as author,
         coalesce((select jsonb_agg(jsonb_build_object('id', pr.id, 'reaction_type', pr.reaction_type, 'profile_id', pr.profile_id))
                   from post_reactions pr where pr.post_id = p.id), '[]'::jsonb) as reactions
  from posts p
  join profiles a on a.id = p.author_id
  where p.parent_id is null
    and p.hidden_at is null
    and p.scope_id = any(_scope_ids)
    and private.post_scope_discoverable(p.scope_id)
    -- A members-only post in a CLOSED Circle is read by the people inside it and nobody else. This
    -- sits beside the arms below, so no arm (the open feed switch) reaches past it.
    and (p.visibility <> 'group' or private.holds_place_in_scope(p.scope_id))
    and (
         p.visibility = 'public'
      or (p.visibility = 'group'
          and (p.scope_id = any(coalesce(get_my_circle_ids(), '{}'::uuid[]))
               -- The Host, or a steward of the Space that owns the Circle, with no membership row.
               or private.runs_circle(p.scope_id)))
      or (p.visibility = 'region' and p.scope_id = get_my_region_id())
      or (p.visibility = 'cluster'
          and (p.scope_id = any(coalesce(get_my_circle_ids(), '{}'::uuid[]))
               or exists (select 1 from circles c where c.id = p.scope_id
                      and ((c.hub_id is not null and c.hub_id = any(coalesce(get_my_hub_ids(), '{}'::uuid[])))
                        or (c.hub_id is null
                            and (c.topical_channel_id = any(coalesce(get_my_tuned_channel_ids(), '{}'::uuid[]))
                                 -- LIVE-730: any of the Circle's Channels, not only the primary.
                                 or exists (select 1 from circle_channels cc
                                             where cc.circle_id = c.id
                                               and cc.topical_channel_id = any(coalesce(get_my_tuned_channel_ids(), '{}'::uuid[]))))))
                  )
               -- LIVE-335 / ADR-1514: a member of the Space that OWNS the Circle reads the Space's
               -- announcements there. The same disjunct the posts policy carries; a definer copy of
               -- the rule says exactly what the policy says, or it is a second rule.
               or private.is_member_of_circle_space(p.scope_id)))
    )
  order by case when _sort = 'relevant' then p.engagement_score end desc nulls last, p.created_at desc
  limit greatest(1, least(coalesce(_limit, 30), 100));
$$;

create or replace function public.feed_for_viewer(_sort text default 'relevant'::text, _limit integer default 40, _lat double precision default null::double precision, _lng double precision default null::double precision, _radius_m integer default null::integer)
 returns table(id uuid, body text, post_type text, is_pinned boolean, created_at timestamp with time zone, media_urls text[], reaction_count integer, comment_count integer, engagement_score numeric, scope_id uuid, visibility text, author jsonb, reactions jsonb, distance_m double precision)
 language sql
 stable security definer
 set search_path to 'public', 'private', 'pg_temp'
as $$
  select p.id, p.body, p.post_type::text, p.is_pinned, p.created_at,
         p.media_urls, p.reaction_count, p.comment_count, p.engagement_score,
         p.scope_id, p.visibility::text,
         jsonb_build_object('id', a.id, 'display_name', a.display_name, 'handle', a.handle,
                            'avatar_url', a.avatar_url, 'community_role', a.community_role,
                            'membership_tier', a.membership_tier, 'is_system', a.is_system) as author,
         coalesce((select jsonb_agg(jsonb_build_object('id', pr.id, 'reaction_type', pr.reaction_type, 'profile_id', pr.profile_id))
                   from post_reactions pr where pr.post_id = p.id), '[]'::jsonb) as reactions,
         dist.distance_m
  from posts p
  join profiles a on a.id = p.author_id
  left join lateral (
    select st_distance(c.geog, st_setsrid(st_makepoint(_lng, _lat), 4326)::geography) as distance_m
    from circles c
    where _lat is not null and _lng is not null and c.id = p.scope_id and c.geog is not null
  ) dist on true
  where p.parent_id is null
    and p.hidden_at is null
    and private.post_scope_discoverable(p.scope_id)
    -- Already live (LIVE-4807): a post on a Space's wall is read only by whoever that wall admits. Kept here so
    -- replacing this function never drops it.
    and (p.scope_space_id is null or private.can_read_space_wall(p.scope_space_id))
    -- A members-only post in a CLOSED Circle is read by the people inside it and nobody else. This
    -- sits beside the arms below, so no arm (the open feed switch) reaches past it.
    and (p.visibility <> 'group' or private.holds_place_in_scope(p.scope_id))
    and (
         coalesce((select value from platform_flags where key = 'feed_open'), false)
      or p.visibility = 'public'
      or (p.visibility = 'group'
          and (p.scope_id = any(coalesce(get_my_circle_ids(), '{}'::uuid[]))
               -- The Host, or a steward of the Space that owns the Circle, with no membership row.
               or private.runs_circle(p.scope_id)))
      or (p.visibility = 'region' and p.scope_id = get_my_region_id())
      or (p.visibility = 'cluster'
          and (p.scope_id = any(coalesce(get_my_circle_ids(), '{}'::uuid[]))
               or exists (select 1 from circles c where c.id = p.scope_id
                      and ((c.hub_id is not null and c.hub_id = any(coalesce(get_my_hub_ids(), '{}'::uuid[])))
                        or (c.hub_id is null
                            and (c.topical_channel_id = any(coalesce(get_my_tuned_channel_ids(), '{}'::uuid[]))
                                 -- LIVE-730: any of the Circle's Channels, not only the primary.
                                 or exists (select 1 from circle_channels cc
                                             where cc.circle_id = c.id
                                               and cc.topical_channel_id = any(coalesce(get_my_tuned_channel_ids(), '{}'::uuid[]))))))
                  )))
    )
  order by
    case when _sort = 'nearby' and dist.distance_m is not null and dist.distance_m <= coalesce(_radius_m, 1e9) then 0 else 1 end,
    case when _sort = 'nearby' then dist.distance_m end asc nulls last,
    case when _sort = 'relevant' then p.engagement_score end desc nulls last,
    p.created_at desc
  limit greatest(1, least(coalesce(_limit, 40), 100));
$$;

revoke all on function public.scoped_feed_for_viewer(uuid[], text, integer) from public, anon;
grant execute on function public.scoped_feed_for_viewer(uuid[], text, integer) to authenticated;
revoke all on function public.feed_for_viewer(text, integer, double precision, double precision, integer) from public, anon;
grant execute on function public.feed_for_viewer(text, integer, double precision, double precision, integer) to authenticated;

-- CATALOG PROOF: both readers carry both rules, and neither became callable signed out.
do $$
declare v_def text;
begin
  for v_def in
    select pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('feed_for_viewer', 'scoped_feed_for_viewer')
  loop
    if v_def not like '%holds_place_in_scope(p.scope_id)%' then
      raise exception 'a feed reader does not keep members-only posts inside a closed Circle';
    end if;
    if v_def not like '%runs_circle(p.scope_id)%' then
      raise exception 'a feed reader does not let the person who runs a Circle read it';
    end if;
  end loop;
  if exists (
    select 1 from information_schema.role_routine_grants
     where routine_schema = 'public' and routine_name in ('feed_for_viewer', 'scoped_feed_for_viewer')
       and privilege_type = 'EXECUTE' and grantee in ('anon', 'PUBLIC')
  ) then
    raise exception 'a feed reader became anon-executable; the verdict is authenticated';
  end if;
end $$;

commit;
