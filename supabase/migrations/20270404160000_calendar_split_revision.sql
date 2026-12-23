-- Path A, Calendar. Keep the original split in one transaction under caller RLS.
-- Carry the exact updated_at from the form to the locked master. A new required
-- argument means the app also fails closed if the database has not upgraded yet.
-- This step only ADDS the five-argument form, so the code on production today keeps working.
-- 20270404170000 makes the old form refuse, once the code that sends a revision is live.
-- Rollback together with the application: restore the original four-argument
-- definition from 20270345008800 and retire the five-argument overload.

create or replace function public.split_calendar_series(
  p_space_id uuid,
  p_entry_id uuid,
  p_day date,
  p_override jsonb,
  p_expected_revision timestamptz
)
returns uuid
language plpgsql
security invoker
set search_path = ''
-- 🔴 UTC, PINNED. starts_at holds the Space's wall clock as UTC PARTS (docs/EVENTS-CALENDAR.md,
-- LIVE-514), so the anchor's day key is its UTC date and the occurrence on p_day is that span moved
-- by whole days. Both the ::date cast and the day arithmetic below read the session zone, and a
-- session in any other zone would shift a date or an hour; pinning the function's zone is what makes
-- them exact, and it is why no time here is ever resolved through a named zone.
set timezone = 'UTC'
as $$
declare
  m public.space_calendar_entries%rowtype;
  v_profile_id uuid := private.get_my_profile_id();
  v_shift interval;
  v_updated integer;
  v_id uuid;
begin
  if p_space_id is null or p_entry_id is null or p_day is null then
    raise exception 'split_calendar_series: a space, an entry and a day are required';
  end if;
  if p_override is null or jsonb_typeof(p_override) <> 'object' then
    raise exception 'split_calendar_series: the override must be a json object';
  end if;
  if v_profile_id is null then
    raise exception 'no profile for the current user';
  end if;

  select * into m
    from public.space_calendar_entries
   where id = p_entry_id and space_id = p_space_id and removed_at is null
     for update;
  if not found then
    raise exception 'split_calendar_series: entry not found';
  end if;
  -- Check AFTER the lock: a concurrent edit may commit while we wait.
  if p_expected_revision is null or m.updated_at is distinct from p_expected_revision
      or m.published_event_id is not null then
    raise exception using errcode = 'FQ409', message = 'split_calendar_series: stale revision';
  end if;
  if m.recurrence_rule is null then
    raise exception 'split_calendar_series: entry does not repeat';
  end if;
  if p_day = any (m.exception_dates) then
    raise exception 'split_calendar_series: that day is already skipped';
  end if;

  -- Under the pinned zone above, starts_at::date IS the anchor's day key.
  v_shift := (p_day - m.starts_at::date) * interval '1 day';

  update public.space_calendar_entries
     set exception_dates = array(select distinct d from unnest(m.exception_dates || p_day) as d order by d)
   where id = m.id and space_id = m.space_id and removed_at is null;
  get diagnostics v_updated = row_count;
  if v_updated <> 1 then
    raise exception 'split_calendar_series: the series could not be updated';
  end if;

  insert into public.space_calendar_entries (
    space_id, kind, title, notes, location, all_day, starts_at, ends_at, time_zone,
    status, blocks_time, visibility, stage, description, hold_expires_at, plan_id,
    recurrence_rule, exception_dates, option_group, published_event_id, removed_at, removed_by,
    source_kind, source_id, metadata, created_by
  ) values (
    m.space_id,
    coalesce(p_override->>'kind', m.kind),
    coalesce(p_override->>'title', m.title),
    case when p_override ? 'notes' then p_override->>'notes' else m.notes end,
    case when p_override ? 'location' then p_override->>'location' else m.location end,
    coalesce((p_override->>'all_day')::boolean, m.all_day),
    coalesce((p_override->>'starts_at')::timestamptz, m.starts_at + v_shift),
    coalesce((p_override->>'ends_at')::timestamptz, m.ends_at + v_shift),
    coalesce(p_override->>'time_zone', m.time_zone),
    coalesce(p_override->>'status', m.status),
    coalesce((p_override->>'blocks_time')::boolean, m.blocks_time),
    coalesce(p_override->>'visibility', m.visibility),
    case when p_override ? 'stage' then p_override->>'stage' else m.stage end,
    case when p_override ? 'description' then p_override->>'description' else m.description end,
    case when p_override ? 'hold_expires_at' then (p_override->>'hold_expires_at')::timestamptz else m.hold_expires_at end,
    case when p_override ? 'plan_id' then (p_override->>'plan_id')::uuid else m.plan_id end,
    null,
    '{}'::date[],
    null,
    null,
    null,
    null,
    m.source_kind,
    m.source_id,
    m.metadata,
    v_profile_id
  )
  returning id into v_id;

  return v_id;
end;
$$;

comment on function public.split_calendar_series(uuid, uuid, date, jsonb, timestamptz) is
  'Split a single occurrence only when the locked master matches the displayed revision. The skip and replacement are atomic under caller RLS.';

revoke all on function public.split_calendar_series(uuid, uuid, date, jsonb, timestamptz) from public;
revoke all on function public.split_calendar_series(uuid, uuid, date, jsonb, timestamptz) from anon;
revoke all on function public.split_calendar_series(uuid, uuid, date, jsonb, timestamptz) from authenticated;
grant execute on function public.split_calendar_series(uuid, uuid, date, jsonb, timestamptz) to authenticated;
