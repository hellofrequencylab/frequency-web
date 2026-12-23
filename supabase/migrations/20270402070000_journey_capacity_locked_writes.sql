-- Journeys: count and write under one lock, so a publish allotment or a seat count cannot be passed
-- by two requests at once. PROPOSAL (Path B, Journeys). Not applied anywhere.
--
-- WHAT WAS WRONG. Publishing a Journey (lib/journeys/publish-gate.ts) and taking a seat
-- (lib/journeys/free-enrol-gate.ts, app/(main)/journeys/run-actions.ts) each counted in one request
-- and wrote in another. Two people taking the last place both read the same count, both passed and
-- both wrote: a free owner ended with two published Journeys, a Journey capped at 12 seated 13, and
-- a Circle Run could seat a whole roster past the cap.
--
-- WHAT THIS DOES. Two functions, each taking one advisory lock for the owner of the allotment,
-- counting, and writing everything or nothing.
--
-- THE NUMBERS STAY APP POLICY. The caller passes the cap, or null for no limit (the plan ladder,
-- the grace window, grandfathering and staff waivers are decided in lib/pricing, never here). The
-- one number read here is the author's own seat count, journey_plans.enroll_cap, because it is a
-- column on the row being locked.
--
-- NOTHING ALREADY THERE IS EVER TAKEN AWAY. An owner over their number after a plan downgrade keeps
-- every published Journey and every seated person. Both functions only ever refuse growth, and a
-- Journey that is already published may move between "by link" and "in the library" freely.
--
-- A RETRY IS SAFE WITHOUT A SEPARATE KEY. The thing being written is its own identity: a Journey is
-- published or it is not, and a person holds a seat in a Journey (or a Run) or does not. A request
-- sent twice finds its own write and answers "already_published" / "replayed" with no second count.
--
--   journey_publish_within_cap(_plan, _visibility, _cap, _space) -> jsonb { status, used }
--     published          the Journey was a draft and is now live
--     already_published  it was live already (a retry, or a move between the two live states)
--     over_cap           nothing written; used = the owner's other live Journeys
--     scope_changed      nothing written; the Journey no longer belongs to the Space the caller named
--     not_found          nothing written
--   _space set   the Space's allotment: every live Journey stamped to that Space
--   _space null  the author's allotment: every live Journey they authored
--
--   journey_seats_take_within_cap(_plan, _profiles, _people_cap, _people_scope, _run) -> jsonb
--     { status, written, needed, used }
--     seated       every row was written (solo seats, or the seats of one Run when _run is set)
--     replayed     every person already holds that seat; nothing written
--     full         nothing written; the author's seat count (enroll_cap) cannot hold them all
--     people_full  nothing written; the plan's people allowance (_people_cap) cannot hold them all
--     not_found    nothing written
--   _people_scope 'journey'  _people_cap counts people active on this Journey
--   _people_scope 'author'   _people_cap counts people active across every Journey of this author
--   A person who already has any seat in the Journey is not counted a second time.
--
-- LOCK SCOPE (Path A answer 9: by Space and meter). One lock per call, keyed by meter and owner:
-- the Space when the Journey is stamped to one, else the author, else the Journey itself. The root
-- Space is not a tenant, so a Journey stamped to it locks on its author.
--
-- WRITERS THAT DO NOT TAKE THIS LOCK, named so nobody assumes they do: grant_paid_commerce_journey
-- (a paid seat, checked at checkout start, Path A's function) and a mid-flight Run joiner
-- (lib/journeys/runs.ts enrollInRun).
--
-- SECURITY INVOKER, service role only. Additive, and safe to re-run. The app calls these when they
-- are installed and falls back to its earlier count-then-write when they are not
-- (lib/journeys/capacity.ts), so this file and the app code can ship in either order.
-- Undo:
--   drop function if exists public.journey_publish_within_cap(uuid, text, integer, uuid);
--   drop function if exists public.journey_seats_take_within_cap(uuid, uuid[], integer, text, uuid);

create or replace function public.journey_publish_within_cap(
  _plan       uuid,
  _visibility text,
  _cap        integer,
  _space      uuid
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_author  uuid;
  v_space   uuid;
  v_current text;
  v_used    integer;
begin
  if _plan is null or _visibility is null or _visibility not in ('unlisted', 'public') then
    raise exception 'a Journey and a live visibility (unlisted or public) are required' using errcode = '22023';
  end if;

  -- Read the owner first (no lock), so the lock can be named after them.
  select author_id into v_author from public.journey_plans where id = _plan;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  -- One publisher at a time per allotment. Released when the transaction ends. Each statement below
  -- takes a fresh snapshot, so whoever waited here counts what the first publisher committed.
  perform pg_advisory_xact_lock(hashtextextended(
    'journey_publish:' || coalesce('space:' || _space::text, 'author:' || v_author::text, 'plan:' || _plan::text), 0));

  select author_id, space_id, visibility into v_author, v_space, v_current
  from public.journey_plans where id = _plan for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if _space is not null and v_space is distinct from _space then
    return jsonb_build_object('status', 'scope_changed');
  end if;

  -- Already live: it holds its place already. Moving between the two live states is never counted.
  if v_current in ('unlisted', 'public') then
    if v_current <> _visibility then
      update public.journey_plans set visibility = _visibility, updated_at = now() where id = _plan;
    end if;
    return jsonb_build_object('status', 'already_published');
  end if;

  if _cap is not null then
    if _space is not null then
      select count(*) into v_used from public.journey_plans
      where space_id = _space and visibility in ('unlisted', 'public') and id <> _plan;
    elsif v_author is not null then
      select count(*) into v_used from public.journey_plans
      where author_id = v_author and visibility in ('unlisted', 'public') and id <> _plan;
    else
      v_used := 0;
    end if;
    if v_used >= _cap then
      return jsonb_build_object('status', 'over_cap', 'used', v_used);
    end if;
  end if;

  update public.journey_plans set visibility = _visibility, updated_at = now() where id = _plan;
  return jsonb_build_object('status', 'published', 'used', coalesce(v_used, 0));
end;
$$;

comment on function public.journey_publish_within_cap(uuid, text, integer, uuid) is
  'Publishes one Journey under one advisory lock per allotment owner (the Space when _space is set, else the author). The app passes the cap; null means no limit. Never unpublishes anything. Called by lib/journeys/capacity.ts through the service-role client only.';

revoke execute on function public.journey_publish_within_cap(uuid, text, integer, uuid) from public, anon, authenticated;
grant execute on function public.journey_publish_within_cap(uuid, text, integer, uuid) to service_role;


create or replace function public.journey_seats_take_within_cap(
  _plan         uuid,
  _profiles     uuid[],
  _people_cap   integer,
  _people_scope text,
  _run          uuid
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_author   uuid;
  v_space    uuid;
  v_root     uuid;
  v_seat_cap integer;
  v_people   uuid[];
  v_needed   integer;
  v_active   integer;
  v_used     integer;
  v_written  integer;
begin
  if _plan is null or _profiles is null or cardinality(_profiles) = 0 then
    raise exception 'a Journey and at least one person are required' using errcode = '22023';
  end if;
  if _people_cap is not null and (_people_scope is null or _people_scope not in ('journey', 'author')) then
    raise exception 'a people cap needs a scope: journey or author' using errcode = '22023';
  end if;
  select array_agg(distinct p) into v_people from unnest(_profiles) p where p is not null;
  if v_people is null then
    raise exception 'a Journey and at least one person are required' using errcode = '22023';
  end if;

  select author_id, space_id into v_author, v_space from public.journey_plans where id = _plan;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  select id into v_root from public.spaces where type = 'root' limit 1;
  if v_space is not distinct from v_root then
    v_space := null;
  end if;

  -- One writer at a time per owner of the seats. Released when the transaction ends.
  perform pg_advisory_xact_lock(hashtextextended(
    'journey_seats:' || coalesce('space:' || v_space::text, 'author:' || v_author::text, 'plan:' || _plan::text), 0));

  select enroll_cap into v_seat_cap from public.journey_plans where id = _plan for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if _run is not null and not exists (select 1 from public.journey_runs r where r.id = _run and r.plan_id = _plan) then
    raise exception 'that Run does not belong to this Journey' using errcode = '22023';
  end if;

  -- New people: those with no seat of any kind in this Journey. Someone already in keeps the seat
  -- they have and is not counted twice (the same rule the app's own checks use).
  select count(*) into v_needed from unnest(v_people) p
  where not exists (select 1 from public.journey_enrollments e where e.plan_id = _plan and e.profile_id = p);

  if v_needed > 0 then
    select count(*) into v_active from public.journey_enrollments
    where plan_id = _plan and completed_at is null;
    -- The author's own seat count. null or a nonsense number never blocks (journeyHasRoom).
    if v_seat_cap is not null and v_seat_cap > 0 and v_active + v_needed > v_seat_cap then
      return jsonb_build_object('status', 'full', 'used', v_active, 'needed', v_needed);
    end if;
    if _people_cap is not null then
      if _people_scope = 'author' and v_author is not null then
        select count(*) into v_used from public.journey_enrollments e
        join public.journey_plans p on p.id = e.plan_id
        where p.author_id = v_author and e.completed_at is null;
      else
        v_used := v_active;
      end if;
      if v_used + v_needed > _people_cap then
        return jsonb_build_object('status', 'people_full', 'used', v_used, 'needed', v_needed);
      end if;
    end if;
  end if;

  -- All of them or none of them: one statement, and any failure (a person who does not exist, a
  -- seat written by a writer outside this lock) aborts the whole call.
  if _run is null then
    insert into public.journey_enrollments (profile_id, plan_id)
    select p, _plan from unnest(v_people) p
    where not exists (select 1 from public.journey_enrollments e
                      where e.plan_id = _plan and e.profile_id = p and e.run_id is null);
  else
    insert into public.journey_enrollments (profile_id, plan_id, run_id)
    select p, _plan, _run from unnest(v_people) p
    where not exists (select 1 from public.journey_enrollments e
                      where e.profile_id = p and e.run_id = _run);
  end if;
  get diagnostics v_written = row_count;

  return jsonb_build_object(
    'status', case when v_written = 0 then 'replayed' else 'seated' end,
    'written', v_written, 'needed', v_needed);
end;
$$;

comment on function public.journey_seats_take_within_cap(uuid, uuid[], integer, text, uuid) is
  'Seats one or more people in a Journey (solo, or in one Run when _run is set) under one advisory lock per owner of the seats, all or nothing. Reads journey_plans.enroll_cap itself; the app passes the plan''s people allowance, null for no limit. Called by lib/journeys/capacity.ts through the service-role client only.';

revoke execute on function public.journey_seats_take_within_cap(uuid, uuid[], integer, text, uuid) from public, anon, authenticated;
grant execute on function public.journey_seats_take_within_cap(uuid, uuid[], integer, text, uuid) to service_role;
