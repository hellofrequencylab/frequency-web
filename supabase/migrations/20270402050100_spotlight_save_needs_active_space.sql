-- A Space that is suspended or archived takes no Spotlight save.
--
-- THE GAP. The Spotlight console actions resolve the Space with getVisibleSpaceBySlug, which answers
-- nothing for a Space whose status is not 'active', and only then call merge_space_spotlight
-- (20270402050000). That function never reads the status. A save already past the gate when the Space
-- was suspended still wrote, and could publish the page of a suspended Space.
--
-- THE FIX. merge_active_space_spotlight(p_space_id, p_patch) takes the row lock, reads the status under
-- it, and only then hands the patch to merge_space_spotlight in the same transaction. A Space that is
-- not active answers null, exactly as a Space that is not there does, so the caller
-- (lib/spaces/spotlight-store.ts) reports a failed save and stores nothing. A save that was waiting on
-- the row while the suspension committed is refused when it wakes.
--
-- The caller falls back to merge_space_spotlight while this function is missing, so code and migration
-- can ship in either order. Additive and idempotent: create or replace of a new function, no table
-- change, and 20270402050000 is left as it is. Apply after 20270402050000.
--
-- ROLLBACK:
--   drop function if exists public.merge_active_space_spotlight(uuid, jsonb);
--
-- Real-database proof: test/local-db/spotlight_merge.py. No em or en dashes.

begin;

create or replace function public.merge_active_space_spotlight(p_space_id uuid, p_patch jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- The lock first, then the status: a save that raced a suspension waits here and then sees the
  -- suspended row. The merge below takes the same lock again inside this transaction.
  perform 1
     from public.spaces s
    where s.id = p_space_id
      and s.status = 'active'
      for update;
  if not found then
    return null;
  end if;
  return public.merge_space_spotlight(p_space_id, p_patch);
end;
$$;

comment on function public.merge_active_space_spotlight(uuid, jsonb) is
  'merge_space_spotlight for an active Space only: the status is read under the row lock, so a suspended or archived Space takes no Spotlight save. Returns {was_published}, or null for an unknown Space or one that is not active. service_role only: callers are the gated Spotlight console actions through the admin client.';

revoke all on function public.merge_active_space_spotlight(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.merge_active_space_spotlight(uuid, jsonb) to service_role;

commit;
