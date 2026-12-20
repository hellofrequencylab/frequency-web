-- Calendar rows use UTC-encoded wall-clock parts. Accept local timestamp values
-- only, then attach the UTC marker without shifting the supplied clock readings.
create or replace function public.room_rental_calendar_entry(
  p_space uuid, p_reservation uuid, p_actor uuid, p_title text,
  p_start timestamp without time zone, p_end timestamp without time zone, p_zone text
) returns void language sql security invoker set search_path='' as $$
  insert into public.space_calendar_entries(
    space_id, kind, title, starts_at, ends_at, time_zone, source_kind, source_id, created_by, blocks_time
  ) values (
    p_space, 'private', p_title, timezone('UTC',p_start), timezone('UTC',p_end),
    p_zone, 'room_rental', p_reservation, p_actor, false
  )
$$;
revoke all on function public.room_rental_calendar_entry(uuid,uuid,uuid,text,timestamp,timestamp,text) from public, anon, authenticated;
grant execute on function public.room_rental_calendar_entry(uuid,uuid,uuid,text,timestamp,timestamp,text) to service_role;
