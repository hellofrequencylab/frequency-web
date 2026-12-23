-- One capacity unit per room, scoped to a Space. A service edit affects future
-- reservations only. Existing reservations retain the room they actually held.
-- Requires BOOK-004 (btree_gist, chain_id) and BOOK-019 (per-host exclusion).
alter table public.space_service_types add column if not exists room_key text
  check (room_key is null or (char_length(room_key) between 1 and 60
    and room_key ~ '^[a-z0-9][a-z0-9 ._-]*$'
    and room_key = btrim(room_key) and position('  ' in room_key) = 0));
alter table public.space_bookings add column if not exists room_key text;

-- Bind from the service under a row lock. The client cannot choose a different
-- room, skip the lock on a paid hold or race a service move to another Space.
create or replace function public.space_booking_bind_room()
returns trigger language plpgsql set search_path = '' as $$
declare
  mode text;
  host uuid;
begin
  new.room_key := null;
  if new.service_type_id is null then return new; end if;
  select s.room_key, s.host_mode into new.room_key, mode
    from public.space_service_types s
    where s.id = new.service_type_id and s.space_id = new.space_id and s.active
    for share;
  if not found then
    raise exception 'Booking service unavailable' using errcode = '23514';
  end if;
  if mode is distinct from 'turns' and new.host_profile_id is not null then
    raise exception 'Booking host assignment changed' using errcode = '23514';
  end if;
  if mode is not null then
    -- A together booking requires the entire roster. A by-turns booking requires its selected host.
    for host in
      select h.profile_id from public.space_service_type_hosts h
        where h.space_id = new.space_id and h.service_type_id = new.service_type_id
          and (mode = 'together' or h.profile_id = new.host_profile_id) for share
    loop
      -- See listSpaceAssignableAgents. An old roster entry cannot grant a suspended host a new booking.
      perform 1 from public.spaces s where s.id = new.space_id and s.owner_profile_id = host for share;
      if not found then
        perform 1 from public.space_members m
          where m.space_id = new.space_id and m.profile_id = host
            and m.status = 'active' and m.role in ('editor','moderator','admin') for share;
        if not found then
          raise exception 'Booking host no longer active' using errcode = '23514';
        end if;
      end if;
    end loop;
    if not found then
      raise exception 'Booking host unavailable' using errcode = '23514';
    end if;
  end if;
  return new;
end
$$;
revoke execute on function public.space_booking_bind_room() from public, anon, authenticated;
drop trigger if exists space_booking_bind_room on public.space_bookings;
create trigger space_booking_bind_room before insert on public.space_bookings
  for each row execute function public.space_booking_bind_room();

-- A reschedule places the new booking first. Its own chain may overlap,
-- but two racing replacements of one room booking must not both succeed.
create unique index if not exists space_bookings_one_live_room_replacement
  on public.space_bookings (rescheduled_from)
  where room_key is not null and rescheduled_from is not null and status in ('confirmed','pending');

do $$
begin
  -- BOOK-019 already prevents equal hosts from overlapping. A together or
  -- unassigned booking also reserves the entire Space against a named host.
  if not exists (select 1 from pg_constraint where conrelid = 'public.space_bookings'::regclass
    and conname = 'space_bookings_no_overlap_shared_host') then
    alter table public.space_bookings add constraint space_bookings_no_overlap_shared_host
      exclude using gist (
        space_id with =,
        ((host_profile_id is null)::integer) with <>,
        tstzrange(starts_at, ends_at, '[)') with &&,
        chain_id with <>
      ) where (status in ('confirmed','pending'));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.space_bookings'::regclass
    and conname = 'space_bookings_no_overlap_per_room') then
    alter table public.space_bookings add constraint space_bookings_no_overlap_per_room
      exclude using gist (
        space_id with =,
        room_key with =,
        tstzrange(starts_at, ends_at, '[)') with &&,
        chain_id with <>
      ) where (room_key is not null and status in ('confirmed','pending'));
  end if;
end $$;
