-- FOLLOWERS POST ON A SPACE'S COMMUNITY WALL BY DEFAULT (LIVE-3948, owner 2026-12-15).
--
-- Until now a wall with no settings row let only the Space's team and paying members post, and a
-- follower only when the owner switched "followers interact" on. 78 of 83 live Spaces sell no
-- membership, so on almost every wall nobody but the owner could post, and no one but an owner ever
-- had (a follower tried on Aber Stoat Books and was refused). The owner ruled: following is enough
-- to post. Owners can still turn it off in Wall settings, which writes followers_interact = false.
--
--   1. space_wall_settings.followers_interact defaults to true for rows written from now on.
--   2. private.can_post_space_wall reads a missing row as followers_interact = true. The body is
--      the 20270346030000 one with that single coalesce changed.
--
-- No row existed when this was written (0 rows, none with the switch on), so no saved choice flips.
-- Additive and idempotent. Rollback: set the default back to false and re-run 20270346030000's
-- create or replace of private.can_post_space_wall.

alter table public.space_wall_settings alter column followers_interact set default true;

create or replace function private.can_post_space_wall(p_space_id uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public', 'private', 'pg_temp'
as $$
  select exists (
    select 1
    from public.spaces s
    left join public.space_wall_settings w on w.space_id = s.id
    where s.id = p_space_id
      and s.type <> 'root'
      and s.status = 'active'
      and private.get_my_profile_id() is not null
      and not private.is_banned_from_wall(s.id)
      and (
        private.is_space_member(s.id)
        or (
          coalesce(w.post_access, 'members') = 'members'
          and exists (
            select 1 from public.space_memberships sm
            where sm.space_id = s.id
              and sm.member_profile_id = private.get_my_profile_id()
              and sm.status = 'active'
          )
        )
        or (
          coalesce(w.followers_interact, true)
          and exists (
            select 1 from public.space_follows f
            where f.space_id = s.id and f.follower_profile_id = private.get_my_profile_id()
          )
        )
      )
  );
$$;

revoke all on function private.can_post_space_wall(uuid) from public, anon, authenticated;
grant execute on function private.can_post_space_wall(uuid) to authenticated;
