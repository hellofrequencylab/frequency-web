-- QR codes: count and create under one lock, so a quota cannot be passed by two requests at once.
--
-- WHAT WAS WRONG. createSpaceCode, addSpaceCodeBatch and createMarketingCode each counted the existing
-- codes in one request and inserted in another. Two people (or two tabs) taking the last place both read
-- the same count, both passed the check and both inserted, so a Space on 3 codes could end up with 4, or
-- with 27 when the second request was a batch.
--
-- WHAT THIS DOES. One function takes an advisory lock for the owner of the quota, counts, and inserts the
-- whole set or none of it. The CAP ITSELF STAYS APP POLICY (20260713000000_qr_space_id_splash.sql): the
-- caller passes the number, or null for no limit. A Space already over its number (after a plan
-- downgrade) keeps every code. This function only ever refuses new ones.
--
-- Two quotas, the same two the app counts today:
--   _space set    every code of that Space
--   _space null   the member's personal codes: owner = _owner, purpose null, in the root Space or no Space
--
-- A RETRY of a request whose answer was lost sends the same slugs. When every row is already there for
-- the same owner, Space, title and destination, the original ids come back and nothing is written.
--
-- Returns jsonb: { status, ids, used }
--   created     the rows were written, ids in the order sent
--   replayed    the rows were already there from the first attempt, ids in the order sent
--   over_cap    nothing written, used = the count that filled the quota
--   slug_taken  nothing written, at least one short link belongs to another code
--
-- SECURITY INVOKER, service role only: qr_codes stays closed to browser roles for these columns
-- (20270345020774). Additive, and safe to re-run. Apply it BEFORE the app code that calls it: the app
-- refuses to create a code when this function is missing, it never falls back to the unlocked write.
-- Undo: drop function public.qr_codes_create_within_cap(uuid, uuid, integer, jsonb);

create or replace function public.qr_codes_create_within_cap(
  _space uuid,
  _owner uuid,
  _cap   integer,
  _codes jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_wanted  integer;
  v_present integer;
  v_same    integer;
  v_used    integer;
  v_root    uuid;
  v_ids     jsonb;
begin
  if _owner is null or jsonb_typeof(_codes) is distinct from 'array' or jsonb_array_length(_codes) = 0 then
    raise exception 'an owner and at least one code are required' using errcode = '22023';
  end if;
  v_wanted := jsonb_array_length(_codes);

  -- One writer at a time per quota. Released when the transaction ends. The statements below each take
  -- a fresh snapshot, so whoever waited here counts what the first writer committed.
  perform pg_advisory_xact_lock(hashtextextended(
    'qr_codes:' || coalesce('space:' || _space::text, 'member:' || _owner::text), 0));

  if _space is null then
    select id into v_root from public.spaces where type = 'root' limit 1;
  end if;

  select count(*),
         count(*) filter (where q.created_by = _owner
           and q.space_id is not distinct from coalesce(_space, v_root)
           and q.title = c.value ->> 'title'
           and q.target_url = c.value ->> 'target_url'
           and q.purpose is not distinct from c.value ->> 'purpose'
           and q.source_tag is not distinct from c.value ->> 'source_tag'),
         jsonb_agg(q.id order by c.ordinality)
    into v_present, v_same, v_ids
  from jsonb_array_elements(_codes) with ordinality c
  join public.qr_codes q on q.slug = c.value ->> 'slug';
  if v_same = v_wanted then
    return jsonb_build_object('status', 'replayed', 'ids', v_ids);
  elsif v_present > 0 then
    return jsonb_build_object('status', 'slug_taken');
  end if;

  if _cap is not null then
    if _space is not null then
      select count(*) into v_used from public.qr_codes where space_id = _space;
    else
      select count(*) into v_used from public.qr_codes
      where owner_profile_id = _owner and purpose is null
        and (space_id is null or space_id = v_root);
    end if;
    if v_used + v_wanted > _cap then
      return jsonb_build_object('status', 'over_cap', 'used', v_used);
    end if;
  end if;

  begin
    insert into public.qr_codes
      (space_id, slug, title, destination_type, target_url, active, created_by, owner_profile_id,
       purpose, source_tag, style)
    select _space, c.value ->> 'slug', c.value ->> 'title', 'url', c.value ->> 'target_url', true, _owner, _owner,
           c.value ->> 'purpose', c.value ->> 'source_tag', coalesce(c.value -> 'style', '{}'::jsonb)
    from jsonb_array_elements(_codes) with ordinality c
    order by c.ordinality;
  exception when unique_violation then
    -- A slug is unique across every Space, and another Space's writer holds a different lock.
    return jsonb_build_object('status', 'slug_taken');
  end;

  select jsonb_agg(q.id order by c.ordinality) into v_ids
  from jsonb_array_elements(_codes) with ordinality c
  join public.qr_codes q on q.slug = c.value ->> 'slug';
  return jsonb_build_object('status', 'created', 'ids', v_ids);
end;
$$;

comment on function public.qr_codes_create_within_cap(uuid, uuid, integer, jsonb) is
  'Creates one or more redirect codes for a Space (or a member''s personal codes when _space is null) under one advisory lock per quota, all or nothing. The app passes the cap; null means no limit. Called by lib/qr/code-quota.ts through the service-role client only.';

revoke execute on function public.qr_codes_create_within_cap(uuid, uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function public.qr_codes_create_within_cap(uuid, uuid, integer, jsonb) to service_role;
