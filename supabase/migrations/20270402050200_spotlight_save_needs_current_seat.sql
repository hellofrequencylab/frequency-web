-- A Spotlight save is written only for someone who may still manage the Space when the write happens.
--
-- THE GAP. The Spotlight console actions gate on resolveSpaceManageAccess(...).canManage and then call
-- merge_active_space_spotlight (20270402050100_spotlight_save_needs_active_space.sql), which reads the
-- Space's status under the row lock but never asks who is saving. A seat removed, demoted or suspended
-- after the gate and before the write still wrote, and could publish the page.
--
-- THE FIX. merge_seated_space_spotlight(p_actor, p_space_id, p_patch) is a new function. It does not
-- redefine merge_active_space_spotlight or merge_space_spotlight, which stay exactly as 20270402050100
-- and 20270402050000 left them. It takes the Space row lock, reads the status under it, then reads the
-- actor's seat inside the same lock, and only then hands the patch to merge_space_spotlight in the same
-- transaction. The seat row is read FOR SHARE, so a removal or demotion that is still in an open
-- transaction makes the save wait and then see the result. A save that was waiting on the Space row
-- while the seat was removed is refused when it wakes.
--
-- WHO MAY WRITE: the mirror of getSpaceCapabilities' canEditProfile (lib/spaces/entitlements.ts), the
-- same rule save_space_profile_draft (20270346120000) checks:
--   the Space owner; an active member with role editor, moderator or admin; platform staff
--   (profiles.web_role admin or janitor); a central admin of the Space's Network parent who is an active
--   admin of that parent, while the parent is a live Network and the Space is one of its chapters.
--
-- RETURNS jsonb: {"was_published": bool} when written; {"refused": "seat"} when the actor may not manage
-- the Space now; null for an unknown Space or one that is not active (as merge_active_space_spotlight).
-- A null actor raises 22023. A bad patch raises 22023 from merge_space_spotlight.
--
-- The caller (lib/spaces/spotlight-store.ts) passes the profile id it resolved on the server, and falls
-- back to merge_active_space_spotlight, then merge_space_spotlight, only while this function is missing
-- (PGRST202 / 42883), so code and migration can ship in either order. A refusal is never sent on.
--
-- Additive and idempotent: create or replace of a new function, no table change.
-- Apply after 20270402050000 and 20270346009300 (network_central_admins).
--
-- ROLLBACK:
--   drop function if exists public.merge_seated_space_spotlight(uuid, uuid, jsonb);
--
-- Real-database proof: test/local-db/spotlight_seat_at_save.py. No em or en dashes.

begin;

create or replace function public.merge_seated_space_spotlight(p_actor uuid, p_space_id uuid, p_patch jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_space public.spaces%rowtype;
  v_role text;
  v_status text;
  v_allowed boolean;
begin
  if p_actor is null then
    raise exception 'merge_seated_space_spotlight: an actor is required' using errcode = '22023';
  end if;

  -- The lock first, then the status: a save that raced a suspension waits here and then sees it.
  select * into v_space
    from public.spaces s
   where s.id = p_space_id
     and s.status = 'active'
     for update;
  if not found then
    return null;
  end if;

  -- The actor's own seat, read inside the Space lock. FOR SHARE: a removal or demotion still in an open
  -- transaction holds this row, so the save waits for it and reads what it left.
  select m.role, m.status into v_role, v_status
    from public.space_members m
   where m.space_id = p_space_id
     and m.profile_id = p_actor
     for share;

  v_allowed :=
    v_space.owner_profile_id = p_actor
    or (v_status = 'active' and v_role in ('editor', 'moderator', 'admin'))
    or exists (
      select 1 from public.profiles p
       where p.id = p_actor
         and p.web_role in ('admin', 'janitor')
    )
    or exists (
      select 1
        from public.network_central_admins n
        join public.spaces parent on parent.id = n.parent_space_id
        join public.space_members pm on pm.space_id = parent.id and pm.profile_id = p_actor
       where n.profile_id = p_actor
         and n.parent_space_id = v_space.parent_id
         and parent.id <> v_space.id
         and parent.plan = 'network'
         and parent.status = 'active'
         and parent.type is distinct from 'root'
         and parent.parent_id is null
         and parent.owner_profile_id is not null
         and v_space.owner_profile_id = parent.owner_profile_id
         and v_space.type is distinct from 'root'
         and pm.status = 'active'
         and pm.role = 'admin'
    );
  if not coalesce(v_allowed, false) then
    return jsonb_build_object('refused', 'seat');
  end if;

  -- The merge takes the same Space lock again inside this transaction.
  return public.merge_space_spotlight(p_space_id, p_patch);
end;
$$;

comment on function public.merge_seated_space_spotlight(uuid, uuid, jsonb) is
  'merge_space_spotlight for an active Space and an actor who may manage it now: the status and the actor''s seat are read under the Space row lock. Returns {was_published}, {refused: seat} when the actor holds no managing seat, or null for an unknown Space or one that is not active. service_role only: callers are the gated Spotlight console actions through the admin client.';

revoke all on function public.merge_seated_space_spotlight(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.merge_seated_space_spotlight(uuid, uuid, jsonb) to service_role;

commit;
