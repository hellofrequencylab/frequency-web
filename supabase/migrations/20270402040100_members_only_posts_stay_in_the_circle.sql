-- Members-only posts stay inside a closed Circle. PROPOSAL: tested on a disposable local Postgres only.
--
-- WHY. A post written with visibility 'group' is the Circle's members-only post. Four database reads
-- let someone outside a CLOSED Circle (any access but 'open') reach one:
--   1. feed_for_viewer: while platform_flags.feed_open is true (it is seeded true), the reach gate is
--      lifted for every post, so a listed private Circle's members-only posts land in the main feed
--      of every signed-in member, including a person the Circle removed.
--   2. scoped_feed_for_viewer carries the same condition, so the two readers cannot drift apart.
--   3. post_reactions: any member reads every reaction row, so who reacted to a members-only post,
--      and how many, is readable by post id.
--   4. post_mentions: readable by anyone, signed in or not.
-- The posts SELECT policy itself already keys the 'group' arm on get_my_circle_ids(), so a direct
-- read of the post was closed before this file. Its rule is repeated here as a RESTRICTIVE policy so
-- a later permissive arm cannot reopen it.
--
-- THE RULE, in one place: private.holds_place_in_scope (20270402040000). True for anything that is
-- not a closed Circle; inside a closed Circle, its Host and its active members. Open Circles keep
-- today's behaviour, including under the open feed switch. Public posts are not touched.
--
-- Additive and idempotent: two functions replaced with one more condition each, one new helper,
-- three restrictive SELECT policies. No table, column or grant is removed.
--
-- ROLLBACK: drop the three "members-only" policies below; drop function
--   private.can_see_post_side_rows(uuid); re-run both feed functions from 20270346013500 as 20270347200000 left them (no is_demo).

begin;

-- holds_place_in_scope is now read inside SELECT policies that anon is checked against too. For anon
-- it answers false for a closed Circle and true otherwise.
grant execute on function private.holds_place_in_scope(uuid) to anon, authenticated;

-- 1. The rows that hang off a post: reactions and mentions.
create or replace function private.can_see_post_side_rows(p_post_id uuid)
returns boolean
language sql
stable security definer
set search_path to 'public', 'private', 'pg_temp'
as $$
  select not exists (
    select 1 from public.posts p
    where p.id = p_post_id
      and p.visibility = 'group'
      and not private.holds_place_in_scope(p.scope_id)
  );
$$;
revoke all on function private.can_see_post_side_rows(uuid) from public, anon, authenticated;
grant execute on function private.can_see_post_side_rows(uuid) to anon, authenticated;

comment on function private.can_see_post_side_rows(uuid) is
  'May the caller read the reactions and mentions of this post? False only for a members-only (group) post in a closed Circle the caller neither hosts nor belongs to.';

drop policy if exists "posts: members-only posts stay in a closed circle" on public.posts;
create policy "posts: members-only posts stay in a closed circle" on public.posts
  as restrictive for select
  using (visibility <> 'group'::post_visibility or private.holds_place_in_scope(scope_id));

drop policy if exists "post_reactions: members-only posts stay in a closed circle" on public.post_reactions;
create policy "post_reactions: members-only posts stay in a closed circle" on public.post_reactions
  as restrictive for select
  using (private.can_see_post_side_rows(post_id));

drop policy if exists "post_mentions: members-only posts stay in a closed circle" on public.post_mentions;
create policy "post_mentions: members-only posts stay in a closed circle" on public.post_mentions
  as restrictive for select
  using (private.can_see_post_side_rows(post_id));

-- 2. The two feed readers. Copied from 20270346013500 with ONE added condition each (marked).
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
      or (p.visibility = 'group' and p.scope_id = any(coalesce(get_my_circle_ids(), '{}'::uuid[])))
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
      or (p.visibility = 'group' and p.scope_id = any(coalesce(get_my_circle_ids(), '{}'::uuid[])))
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

-- CATALOG PROOF: both readers carry the rule, and neither became callable signed out.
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
