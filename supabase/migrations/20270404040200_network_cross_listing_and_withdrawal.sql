-- SHARED LISTINGS: a Network may use them, and leaving a Collective ends every one of them.
--
-- 1. The app has let a Network parent and its chapters list Circles and Journeys with each other since
--    LIVE-950 (isChapterParentPlan in lib/collective/member-spaces.ts), but the database's own check still
--    named the two Collective plans only. So a Network owner saw the form, was offered the chapters, and
--    every request was refused. The check now agrees. Partners stay a Collective tool: that arm is unchanged.
-- 2. Ending a partnership closed the listings between the two Spaces (20270401091000) but not the ones
--    between the partner and the Collective's OWN member Spaces. Those rows stayed accepted, only hidden,
--    and would have come back on old consent if the partner later joined another Collective.
-- 3. The withdrawal takes the listing rows before the Space rows, the order an accept takes them in, so an
--    accept and a withdrawal at the same moment wait for each other instead of deadlocking.
--
-- ROLLBACK: restore collective_listing_space_live from 20270346009200 and revoke_departing_partner_listings
--   from 20270401091000. Never revive a revoked listing.
begin;

create or replace function public.collective_listing_space_live(p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.spaces s left join public.spaces p on p.id=s.parent_id
 where s.id=p_id and s.type is distinct from 'root' and s.status='active' and s.visibility is distinct from 'private'
 and ((s.parent_id is null and s.plan in ('collective','nonprofit_collective','network')) or
 (p.type is distinct from 'root' and p.parent_id is null and p.status='active' and p.plan in ('collective','nonprofit_collective','network') and p.owner_profile_id=s.owner_profile_id)))
 or exists(select 1 from public.collective_partners cp
 join public.spaces s on s.id=cp.partner_space_id
 join public.spaces h on h.id=cp.hub_space_id
 where cp.partner_space_id=p_id and cp.status='accepted'
 and s.type is distinct from 'root' and s.status='active' and s.visibility is distinct from 'private'
 and h.type is distinct from 'root' and h.status='active' and h.parent_id is null and h.plan in ('collective','nonprofit_collective')
 and h.owner_profile_id=cp.invited_by and s.owner_profile_id=cp.responded_by and s.owner_profile_id<>h.owner_profile_id)
$$;
revoke all on function public.collective_listing_space_live(uuid) from public, anon, authenticated;
grant execute on function public.collective_listing_space_live(uuid) to service_role;

create or replace function public.revoke_departing_partner_listings()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_side uuid[];
begin
  select array_agg(id) into v_side from public.spaces where id = old.hub_space_id or parent_id = old.hub_space_id;
  perform 1 from public.collective_cross_listings
    where status in ('pending','accepted')
      and ((source_space_id = any(v_side) and space_id = old.partner_space_id)
        or (source_space_id = old.partner_space_id and space_id = any(v_side)))
    order by id for update;
  perform 1 from public.spaces where id = any(v_side || old.partner_space_id) order by id for update;
  update public.collective_cross_listings
    set status = 'revoked', responded_at = now()
    where status in ('pending','accepted')
      and ((source_space_id = any(v_side) and space_id = old.partner_space_id)
        or (source_space_id = old.partner_space_id and space_id = any(v_side)));
  return new;
end;
$$;
revoke all on function public.revoke_departing_partner_listings() from public, anon, authenticated, service_role;

commit;
