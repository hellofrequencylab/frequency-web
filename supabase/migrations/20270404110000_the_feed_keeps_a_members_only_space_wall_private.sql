-- THE MAIN FEED KEEPS A MEMBERS-ONLY SPACE WALL PRIVATE (LIVE-4807).
--
-- A Space can set its community wall to members only, and a private Space's wall is closed to everyone
-- else. The posts policy and space_wall_feed both ask private.can_read_space_wall. feed_for_viewer runs
-- as definer and never did, so while the open feed switch is on (its default) every signed-in member was
-- shown those posts in the main feed.
--
-- THE RULE: a post with a Space wall behind it is returned only when can_read_space_wall admits the
-- caller. A wall anyone may read still reaches the feed exactly as before.
--
-- Additive and idempotent: one function replaced, copied from 20270402040200 with ONE added condition.
-- scoped_feed_for_viewer is untouched: it is asked for Circles, and its cluster arm never matches a wall.
--
-- NEEDS 20270402040200 first. ROLLBACK: re-run feed_for_viewer from 20270402040200.

begin;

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
    -- A members-only post in a CLOSED Circle is read by the people inside it and nobody else. This
    -- sits beside the arms below, so no arm (the open feed switch) reaches past it.
    and (p.visibility <> 'group' or private.holds_place_in_scope(p.scope_id))
    -- ADDED: a post on a Space's wall is read by whoever that wall admits, and nobody else. Beside the arms
    -- below, so the open feed switch cannot reach past it.
    and (p.scope_space_id is null or private.can_read_space_wall(p.scope_space_id))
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

revoke all on function public.feed_for_viewer(text, integer, double precision, double precision, integer) from public, anon;
grant execute on function public.feed_for_viewer(text, integer, double precision, double precision, integer) to authenticated;

commit;
