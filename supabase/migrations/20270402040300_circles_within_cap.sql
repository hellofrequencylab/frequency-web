-- Circles: count and write under one lock, so the last place cannot be taken twice.
-- PROPOSAL: tested on a disposable local Postgres only.
--
-- WHAT WAS WRONG. Two meters count Circles, and both counted in one request and wrote in another:
--   space_circles  a Space's Circles (draft, forming, active). createSpaceCircleAction and the
--                  Academy's adoptProgram asked checkSpaceCircleMeter, then inserted the draft.
--   circle_host    the live Circles one member hosts. publishCircle counted, then set the draft live.
-- Two people on the Space team (or two tabs) taking the last place both read the same count, both
-- passed, and both wrote: a Space on 5 ended on 6, a free member hosting 1 ended hosting 2.
--
-- WHAT THIS DOES. Two functions. Each takes an advisory lock scoped to the owner of the quota AND the
-- meter, counts, and writes or refuses, in one call.
--   circle_draft_create_within_cap   lock 'space_circles:<space>'. Inserts the draft row.
--   circle_publish_within_cap        lock 'circle_host:<host>'. Sets one draft live.
-- THE CAP STAYS APP POLICY: the caller passes the number its plan rules give, or null for no limit
-- (gates not live, an unlimited plan, a waived Space). A Space or Host already over the number, after
-- a downgrade, keeps every Circle: these functions only ever refuse a new one.
--
-- A RETRY of a request whose answer was lost writes nothing twice:
--   . a create carries a request key. The first write records it in circle_create_requests; the
--     same key from the same person for the same Space returns the first Circle's id.
--   . a create without a key that names a slug already held by the SAME person's draft in the SAME
--     Space from the SAME Starter is that draft (the Academy's slug is derived, not random).
--   . a publish is keyed by the Circle itself: a Circle that is no longer a draft is 'replayed'.
--
-- Returns jsonb { status, id?, used? }
--   created | published   written
--   replayed              already written by an earlier attempt; id is the original
--   over_cap              nothing written; used = the count that filled the quota
--   slug_taken            nothing written; the slug belongs to another Circle
--   request_mismatch      nothing written; the key was first used by someone else or another Space
--   not_found | not_host  nothing written (publish)
--
-- SECURITY INVOKER, service role only. Additive and safe to re-run. The app falls back to its
-- earlier count-then-write when these functions are not installed, so the order of apply and deploy
-- does not matter; the race stays open until this is applied.
--
-- ROLLBACK: drop function public.circle_draft_create_within_cap(uuid, uuid, integer, jsonb, text);
--   drop function public.circle_publish_within_cap(uuid, uuid, integer);
--   drop table public.circle_create_requests;

begin;

create table if not exists public.circle_create_requests (
  request_key text primary key,
  circle_id   uuid not null references public.circles (id) on delete cascade,
  space_id    uuid not null,
  host_id     uuid not null,
  created_at  timestamptz not null default now()
);
create index if not exists circle_create_requests_circle_idx on public.circle_create_requests (circle_id);

comment on table public.circle_create_requests is
  'One row per keyed "create a Circle in this Space" request, so a retry returns the first Circle instead of taking a second place. Written only by circle_draft_create_within_cap. RLS on with no policy: service role only.';

alter table public.circle_create_requests enable row level security;
revoke all on public.circle_create_requests from public, anon, authenticated;
grant select, insert, delete on public.circle_create_requests to service_role;

create or replace function public.circle_draft_create_within_cap(
  _space   uuid,
  _host    uuid,
  _cap     integer,
  _circle  jsonb,
  _request text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_row   public.circles;
  v_seen  public.circle_create_requests;
  v_have  public.circles;
  v_used  integer;
  v_id    uuid;
begin
  if _space is null or _host is null or jsonb_typeof(_circle) is distinct from 'object'
     or coalesce(_circle ->> 'slug', '') = '' or coalesce(_circle ->> 'name', '') = '' then
    raise exception 'a Space, a Host, a name and a slug are required' using errcode = '22023';
  end if;
  if _request is not null and length(_request) not between 8 and 200 then
    raise exception 'a request key is 8 to 200 characters' using errcode = '22023';
  end if;

  -- One writer at a time per Space and meter. Released when the transaction ends. Each statement
  -- below takes a fresh snapshot, so whoever waited here counts what the first writer committed.
  perform pg_advisory_xact_lock(hashtextextended('space_circles:' || _space::text, 0));

  if _request is not null then
    select * into v_seen from public.circle_create_requests where request_key = _request;
    if found then
      if v_seen.space_id = _space and v_seen.host_id = _host then
        return jsonb_build_object('status', 'replayed', 'id', v_seen.circle_id);
      end if;
      return jsonb_build_object('status', 'request_mismatch');
    end if;
  end if;

  -- The caller's columns, cast by the table's own types. Only the ones named below are written.
  v_row := jsonb_populate_record(null::public.circles, _circle);

  select * into v_have from public.circles where slug = v_row.slug;
  if found then
    if v_have.host_id = _host and v_have.space_id = _space and v_have.status::text = 'draft'
       and v_have.origin_template_id is not distinct from v_row.origin_template_id
       and v_row.origin_template_id is not null then
      return jsonb_build_object('status', 'replayed', 'id', v_have.id);
    end if;
    return jsonb_build_object('status', 'slug_taken');
  end if;

  if _cap is not null then
    select count(*) into v_used from public.circles
     where space_id = _space and status::text in ('draft', 'forming', 'active');
    if v_used + 1 > _cap then
      return jsonb_build_object('status', 'over_cap', 'used', v_used);
    end if;
  end if;

  begin
    insert into public.circles
      (name, about, type, member_cap, status, slug, host_id, member_count, primary_pillar, origin_template_id, space_id)
    select v_row.name, v_row.about, v_row.type, v_row.member_cap, s.status, v_row.slug, _host, 0,
           v_row.primary_pillar, v_row.origin_template_id, _space
      from (select (jsonb_populate_record(null::public.circles, '{"status":"draft"}'::jsonb)).status) s
    returning id into v_id;
  exception when unique_violation then
    -- A slug is unique across every Space, and another Space's writer holds a different lock.
    return jsonb_build_object('status', 'slug_taken');
  end;

  if _request is not null then
    insert into public.circle_create_requests (request_key, circle_id, space_id, host_id)
    values (_request, v_id, _space, _host);
  end if;
  return jsonb_build_object('status', 'created', 'id', v_id);
end;
$$;

comment on function public.circle_draft_create_within_cap(uuid, uuid, integer, jsonb, text) is
  'Creates one draft Circle in a Space under one advisory lock per Space and meter (space_circles). The app passes the cap; null means no limit. A repeated request key, or the same derived Starter slug, returns the first Circle. Called by lib/circles/capacity.ts through the service-role client only.';

revoke execute on function public.circle_draft_create_within_cap(uuid, uuid, integer, jsonb, text) from public, anon, authenticated;
grant execute on function public.circle_draft_create_within_cap(uuid, uuid, integer, jsonb, text) to service_role;

create or replace function public.circle_publish_within_cap(
  _circle uuid,
  _host   uuid,
  _cap    integer
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_host   uuid;
  v_status text;
  v_used   integer;
begin
  if _circle is null or _host is null then
    raise exception 'a Circle and a Host are required' using errcode = '22023';
  end if;

  -- One writer at a time per Host and meter, whichever of their drafts each request publishes.
  perform pg_advisory_xact_lock(hashtextextended('circle_host:' || _host::text, 0));

  select host_id, status::text into v_host, v_status from public.circles where id = _circle for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_host is distinct from _host then
    return jsonb_build_object('status', 'not_host');
  end if;
  if v_status <> 'draft' then
    -- Already live from an earlier attempt (or archived since). Nothing is written or counted again.
    return jsonb_build_object('status', 'replayed', 'id', _circle);
  end if;

  if _cap is not null then
    select count(*) into v_used from public.circles
     where host_id = _host and status::text in ('forming', 'active') and id <> _circle;
    if v_used + 1 > _cap then
      return jsonb_build_object('status', 'over_cap', 'used', v_used);
    end if;
  end if;

  update public.circles c
     set status = (jsonb_populate_record(null::public.circles, '{"status":"active"}'::jsonb)).status
   where c.id = _circle;
  return jsonb_build_object('status', 'published', 'id', _circle);
end;
$$;

comment on function public.circle_publish_within_cap(uuid, uuid, integer) is
  'Sets one draft Circle live under one advisory lock per Host and meter (circle_host). The app passes the cap; null means no limit. A Circle that is no longer a draft is answered as replayed. Called by lib/circles/capacity.ts through the service-role client only.';

revoke execute on function public.circle_publish_within_cap(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.circle_publish_within_cap(uuid, uuid, integer) to service_role;

commit;
