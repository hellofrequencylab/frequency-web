-- Publish the editor snapshot, website theme, shared intro and accent together.
-- Autosave and scheduling continue to use save_website_editor. No new public RPC.
begin;

create or replace function public.publish_website_editor(
  p_space_id uuid, p_expected_revision integer, p_state jsonb, p_effects jsonb
) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare
  patch jsonb := p_effects->'style';
  expected jsonb := p_effects->'expected';
  intro text := p_effects->>'about';
  accent text := p_effects->>'accent';
  fallback_accent text := p_effects->>'defaultAccent';
begin
  if jsonb_typeof(p_state->'published') is distinct from 'object'
     or jsonb_typeof(p_state#>'{published,pages}') is distinct from 'array'
     or jsonb_typeof(p_effects) is distinct from 'object'
     or jsonb_typeof(expected) is distinct from 'object'
     or jsonb_typeof(patch) is distinct from 'object'
     or patch - array['theme','siteStyle','megaTheme'] <> '{}'::jsonb
     or p_effects - array['expected','style','about','accent','defaultAccent'] <> '{}'::jsonb
     or (p_effects ? 'about' and (jsonb_typeof(p_effects->'about') <> 'string' or char_length(intro) not between 1 and 4000))
     or (p_effects ? 'accent' and (accent is null or accent !~ '^#[a-fA-F0-9]{6}$'))
     or (p_effects ? 'defaultAccent' and (fallback_accent is null or fallback_accent !~ '^#[a-fA-F0-9]{6}$')) then
    raise exception 'Invalid website publish payload' using errcode = '22023';
  end if;

  -- Always lock private state before spaces, the same order as ordinary saves.
  -- A stale editor revision writes nothing. The original function still owns
  -- the private/public split, size limit, comment removal and public flag.
  if not public.save_website_editor(p_space_id, p_expected_revision, p_state, true) then
    return false;
  end if;

  -- The first update holds the Space row lock. Check the exact style that the
  -- server used to calculate the patch, preserving unrelated settings. Any
  -- conflict or constraint error rolls back the entire publish, including the
  -- private revision. An owner-picked accent wins over the theme default.
  perform 1 from public.spaces s
  where s.id = p_space_id and expected = jsonb_build_object(
    'theme', s.preferences->'theme',
    'siteStyle', s.preferences->'siteStyle',
    'megaTheme', s.preferences->'megaTheme'
  );
  if not found then
    raise exception 'Website appearance changed' using errcode = 'FQ409';
  end if;
  -- Preserve set_space_preferences semantics: a JSON null clears a style key.
  if patch <> '{}'::jsonb and not public.set_space_preferences(p_space_id, patch) then
    raise exception 'Website style not saved' using errcode = 'FQ409';
  end if;
  if intro is not null or accent is not null or fallback_accent is not null then
    update public.spaces s set
      about = coalesce(intro, s.about),
      brand_accent = coalesce(accent, s.brand_accent, fallback_accent)
    where s.id = p_space_id;
    if not found then
      raise exception 'Website details not saved' using errcode = 'FQ409';
    end if;
  end if;
  return true;
end;
$$;

revoke all on function public.publish_website_editor(uuid, integer, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.publish_website_editor(uuid, integer, jsonb, jsonb) to service_role;

commit;
