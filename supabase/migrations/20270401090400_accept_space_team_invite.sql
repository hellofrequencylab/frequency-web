-- Team, local Path A. One transaction for a role grant and its single-use invitation.
-- Only the trusted server may supply the authenticated, verified email and current
-- license policy. Roll back the matching app first, then drop this function.
create or replace function public.accept_space_team_invite(
  p_space_id uuid, p_invite_id uuid, p_token text,
  p_profile_id uuid, p_auth_user_id uuid, p_verified_email text,
  p_expected jsonb, p_role text, p_seat_limit integer
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  target public.spaces%rowtype;
  invitation public.space_invites%rowtype;
  seat public.space_members%rowtype;
  desired text;
  ladder constant text[] := array['viewer','editor','moderator','admin'];
begin
  -- Serialize accepts for the same Space, including different links competing
  -- for a single seat. Each statement after the lock sees the last commit.
  select * into target from public.spaces
    where id = p_space_id and status = 'active' for no key update;
  if not found then return 'unavailable'; end if;
  select * into invitation from public.space_invites
    where id = p_invite_id and space_id = p_space_id and token = p_token
      and status = 'pending' and lower(btrim(email)) = lower(btrim(p_verified_email))
    for update;
  if not found or invitation.invited_by is null or invitation.expires_at <= clock_timestamp()
    then return 'unavailable'; end if;

  perform 1 from public.profiles
    where id = p_profile_id and auth_user_id = p_auth_user_id and is_active for share;
  if not found then return 'denied'; end if;
  -- A withdrawn grant must also fail when the issuer changes during the request.
  if invitation.invited_by is distinct from target.owner_profile_id then
    perform 1 from public.space_members
      where space_id = p_space_id and profile_id = invitation.invited_by
        and role = 'admin' and status = 'active' for share;
    if not found then
      -- Same narrow, named Network grant as centralAdminReachesChapter.
      perform 1 from public.spaces parent
        join public.network_central_admins central on central.parent_space_id = parent.id
        join public.space_members m on m.space_id = parent.id and m.profile_id = central.profile_id
       where parent.id = target.parent_id and parent.id <> target.id
         and parent.owner_profile_id = target.owner_profile_id
         and parent.parent_id is null and parent.plan = 'network' and parent.status = 'active'
         and parent.type <> 'root' and target.type <> 'root'
         and central.profile_id = invitation.invited_by and m.role = 'admin' and m.status = 'active'
       for share of parent, central, m;
      if not found then return 'denied'; end if;
    end if;
  end if;

  select * into seat from public.space_members
   where space_id = p_space_id and profile_id = p_profile_id for update;
  if seat.status = 'suspended' then return 'denied'; end if;
  if seat.id is distinct from (p_expected->>'id')::uuid
      or seat.role is distinct from (p_expected->>'role')
      or seat.status is distinct from (p_expected->>'status') then
    -- An old upgrade cannot be replayed after removal or demotion.
    update public.space_invites set status = 'revoked' where id = invitation.id;
    return 'stale';
  end if;
  desired := invitation.role;
  if seat.status = 'active' and array_position(ladder, seat.role) > array_position(ladder, desired)
    then desired := seat.role; end if;
  if desired is distinct from p_role then return 'denied'; end if;
  if p_seat_limit is not null and desired <> 'viewer'
      and (seat.status is distinct from 'active' or seat.role = 'viewer')
      and (select count(*) from public.space_members where space_id = p_space_id
        and status = 'active' and role in ('editor','moderator','admin')) >= p_seat_limit
    then return 'full'; end if;

  -- Check expiry again after waiting for locks. Any error below aborts BOTH writes.
  update public.space_invites set status = 'accepted', accepted_at = clock_timestamp()
    where id = invitation.id and status = 'pending' and expires_at > clock_timestamp();
  if not found then return 'unavailable'; end if;
  if seat.id is null then
    insert into public.space_members(space_id, profile_id, role, status, invited_by)
      values (p_space_id, p_profile_id, desired, 'active', invitation.invited_by);
  else
    update public.space_members set role = desired, status = 'active', invited_by = invitation.invited_by
      where id = seat.id and space_id = p_space_id and profile_id = p_profile_id;
  end if;
  if not found then raise exception 'Missing membership write'; end if;
  return 'accepted';
end;
$$;
revoke all on function public.accept_space_team_invite(uuid,uuid,text,uuid,uuid,text,jsonb,text,integer) from public, anon, authenticated;
grant execute on function public.accept_space_team_invite(uuid,uuid,text,uuid,uuid,text,jsonb,text,integer) to service_role;
