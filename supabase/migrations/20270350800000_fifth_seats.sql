-- LIVE-4599. The Fifth Seat reservation record: one row per person, and a log of what happened to it.
--
-- Shaped for the whole life of a seat, so the paid phase adds columns and replaces nothing. Only
-- `reserved` and `released` are written today: a reservation holds a place in line and takes no money.
-- Both tables are service role only. Every read and write goes through lib/fifth-seat/reservations.ts.
create table if not exists public.fifth_seats (
  id uuid primary key default gen_random_uuid(),
  -- The holder. Unique is how one seat per person is held.
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  status text not null default 'reserved' check (status in ('reserved', 'released', 'paid', 'refunded')),
  -- The person whose link they arrived on. Written once, and never their own.
  invited_by uuid references public.profiles(id) on delete set null,
  -- Their place in line.
  reserved_at timestamptz not null default now(),
  -- When they agreed to one email on the day seats open.
  notify_ok_at timestamptz,
  constraint fifth_seats_no_self_invite check (invited_by is null or invited_by <> profile_id)
);
alter table public.fifth_seats enable row level security;
revoke all on public.fifth_seats from public, anon, authenticated;
grant select, insert, update, delete on public.fifth_seats to service_role;
create index if not exists fifth_seats_invited_by on public.fifth_seats (invited_by);
create index if not exists fifth_seats_line on public.fifth_seats (status, reserved_at);

-- What happened to each seat and who did it. Append only: the service role may read and add a line, and
-- may not change or remove one. A line goes only when its seat does (the holder's account is deleted).
create table if not exists public.fifth_seat_events (
  id uuid primary key default gen_random_uuid(),
  seat_id uuid not null references public.fifth_seats(id) on delete cascade,
  kind text not null check (kind in ('reserved', 'released', 'paid', 'refunded', 'claimed', 'exported')),
  actor_profile_id uuid references public.profiles(id) on delete set null,
  -- Ids and closed values only. Never a name, an email address or free text.
  detail jsonb not null default '{}'::jsonb check (jsonb_typeof(detail) = 'object'),
  created_at timestamptz not null default now()
);
alter table public.fifth_seat_events enable row level security;
revoke all on public.fifth_seat_events from public, anon, authenticated;
revoke all on public.fifth_seat_events from service_role;
grant select, insert on public.fifth_seat_events to service_role;
create index if not exists fifth_seat_events_seat on public.fifth_seat_events (seat_id, created_at);
create index if not exists fifth_seat_events_actor on public.fifth_seat_events (actor_profile_id);

-- The two writes. Each runs as one transaction, so a seat and its log line are saved together or not at
-- all, and two taps at the same moment still make one seat. Service role only: the server passes the
-- signed-in person's own profile id, never an id a browser supplied.
--
-- The order of the log. A line is stamped with the server clock read while its transaction holds the
-- seat's row, never with the transaction's start. So the lines of one seat always sort in the order
-- they took effect, even when a reserve and a let-go overlap, and a count replayed from the log
-- (lib/fifth-seat/cutoff.ts) agrees with the seats themselves. A reserved line carries the same instant
-- as the seat's place in line.
--
-- Reserve. A first ask makes the seat, with the inviter it arrived with (never the holder). A seat that
-- was let go comes back as the same row with the inviter it already had. A seat already held is left
-- exactly as it is and nothing is logged.
create or replace function public.fifth_seat_reserve(p_profile_id uuid, p_invited_by uuid default null)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
  v_invited boolean;
  v_mode text := 'new';
  -- One reading of the clock for the seat and for its log line. A new seat has no earlier line to
  -- sort against, so reading it here is safe; a seat that comes back reads it again below.
  v_at timestamptz := clock_timestamp();
begin
  insert into public.fifth_seats (profile_id, invited_by, reserved_at, notify_ok_at)
  values (p_profile_id, nullif(p_invited_by, p_profile_id), v_at, v_at)
  on conflict (profile_id) do nothing
  returning id, invited_by is not null into v_id, v_invited;

  if v_id is null then
    -- Hold the row before reading the clock: whoever changed this seat last has finished by now, so
    -- this line is stamped after every line already in the seat's log.
    select id into v_id
    from public.fifth_seats
    where profile_id = p_profile_id and status = 'released'
    for update;
    if v_id is not null then
      v_at := clock_timestamp();
      update public.fifth_seats
      set status = 'reserved', reserved_at = v_at, notify_ok_at = v_at
      where id = v_id
      returning invited_by is not null into v_invited;
      v_mode := 'again';
    end if;
  end if;

  if v_id is null then
    select id into v_id from public.fifth_seats where profile_id = p_profile_id;
    return jsonb_build_object('seat_id', v_id, 'created', false);
  end if;

  insert into public.fifth_seat_events (seat_id, kind, actor_profile_id, detail, created_at)
  values (v_id, 'reserved', p_profile_id, jsonb_build_object('mode', v_mode, 'invited', v_invited), v_at);
  return jsonb_build_object('seat_id', v_id, 'created', true);
end;
$$;
revoke all on function public.fifth_seat_reserve(uuid, uuid) from public, anon, authenticated;
grant execute on function public.fifth_seat_reserve(uuid, uuid) to service_role;

-- Release. Only a reserved seat can be let go by its holder. The row stays, so the person keeps their
-- inviter and can come back; their place in line is taken again when they do.
create or replace function public.fifth_seat_release(p_profile_id uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  -- Hold the row first, then read the clock for the line (see "The order of the log" above).
  select id into v_id
  from public.fifth_seats
  where profile_id = p_profile_id and status = 'reserved'
  for update;

  if v_id is null then
    return jsonb_build_object('seat_id', null, 'released', false);
  end if;

  update public.fifth_seats set status = 'released' where id = v_id;
  insert into public.fifth_seat_events (seat_id, kind, actor_profile_id, created_at)
  values (v_id, 'released', p_profile_id, clock_timestamp());
  return jsonb_build_object('seat_id', v_id, 'released', true);
end;
$$;
revoke all on function public.fifth_seat_release(uuid) from public, anon, authenticated;
grant execute on function public.fifth_seat_release(uuid) to service_role;
