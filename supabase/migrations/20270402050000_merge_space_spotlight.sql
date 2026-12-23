-- A Space Spotlight save changes only the field it owns.
--
-- THE GAP. spaces.preferences.spotlight = { published, layout, look } has three writers in the Spotlight
-- editor: the publish switch, the layout autosave and the look picker. set_space_preferences
-- (20270346011200) merges top-level keys only, so each writer read the whole `spotlight` object, changed
-- one field and sent all of it back. An autosave in one tab that read the page as live, landing after an
-- unpublish in another, put the page back on the network. merge_profile_meta_path (20270345002300) closed
-- the same gap for the personal Spotlight; this is its twin for a Space.
--
-- THE FIX. merge_space_spotlight(p_space_id, p_patch) takes the row lock, merges the patch into the stored
-- `spotlight` object, and answers whether the page was live before, so a publish is counted once however
-- many tabs send it. Only published, layout and look are accepted; a JSON null deletes layout or look.
-- A Space that is not there answers null.
--
-- Callers fall back to set_space_preferences while this function is missing, so code and migration can
-- ship in either order. Additive and idempotent: create or replace, no table change.
--
-- ROLLBACK:
--   drop function if exists public.merge_space_spotlight(uuid, jsonb);
--
-- Real-database race proof: test/local-db/spotlight_merge.py. No em or en dashes.

begin;

create or replace function public.merge_space_spotlight(p_space_id uuid, p_patch jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_prefs jsonb;
  v_node jsonb;
  v_was boolean;
begin
  if p_space_id is null or p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'merge_space_spotlight: the patch must be a JSON object' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_object_keys(p_patch) k where k not in ('published', 'layout', 'look')) then
    raise exception 'merge_space_spotlight: only published, layout and look are written here' using errcode = '22023';
  end if;
  if p_patch ? 'published' and jsonb_typeof(p_patch -> 'published') <> 'boolean' then
    raise exception 'merge_space_spotlight: published must be true or false' using errcode = '22023';
  end if;

  -- The lock first, then the read: a second save waits here and then sees what the first one stored.
  select case when jsonb_typeof(s.preferences) = 'object' then s.preferences else '{}'::jsonb end
    into v_prefs
    from public.spaces s
   where s.id = p_space_id
     for update;
  if not found then
    return null;
  end if;

  v_node := v_prefs -> 'spotlight';
  if v_node is null or jsonb_typeof(v_node) <> 'object' then
    v_node := '{}'::jsonb;
  end if;
  v_was := coalesce(v_node -> 'published' = 'true'::jsonb, false);

  -- A Spotlight that was never published says so, as the console has always stored it.
  v_node := '{"published": false}'::jsonb || v_node || p_patch;
  if v_node -> 'layout' = 'null'::jsonb then v_node := v_node - 'layout'; end if;
  if v_node -> 'look' = 'null'::jsonb then v_node := v_node - 'look'; end if;

  update public.spaces s
     set preferences = v_prefs || jsonb_build_object('spotlight', v_node)
   where s.id = p_space_id;

  return jsonb_build_object('was_published', v_was);
end;
$$;

comment on function public.merge_space_spotlight(uuid, jsonb) is
  'Merges published, layout or look into spaces.preferences.spotlight under the row lock, so a layout autosave never undoes an unpublish. Returns {was_published}, or null for an unknown Space. service_role only: callers are the gated Spotlight console actions through the admin client.';

revoke all on function public.merge_space_spotlight(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.merge_space_spotlight(uuid, jsonb) to service_role;

commit;
