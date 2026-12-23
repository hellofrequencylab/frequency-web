-- The door admits one person once, across stations, passes and late offline scans (Check-in & Loyalty).
-- PROPOSED. Tested on a disposable database only (test/local-db/checkin_admission.py).
--
-- WHAT WAS WRONG.
--   1. One person can hold two passes for one event: their RSVP and the ticket they bought. Each pass
--      admitted once, so the pair admitted two people. The roster lists that member on the RSVP row
--      while the scanner marked the ticket row, so a scanned member read as not attended, could not be
--      undone from the roster, and never reached the attendance counts that read event_rsvps.
--   2. A second "Mark attended" from a stale roster replaced the first admission's time and marker.
--   3. An event cancelled between the scanner's read and its write still admitted.
--   4. A scan taken with no connection had nowhere to go.
--   5. Undoing an admission set attended_at to null and left no trace that it had ever happened.
--
-- WHAT THIS ADDS.
--   * attended_cleared_at on both seat tables, and a trigger that keeps the first admission and stamps
--     when one was taken back. A scan taken before a reversal can then never re-admit by syncing late.
--   * a mirror from a member's RSVP to the one ticket that is the same person (their linked ticket, else
--     the oldest live one, the ticket their own pass shows). Other tickets they bought are other people.
--     Guests keep one mark, on the ticket: the roster lists a guest's RSVP and ticket as two rows.
--   * event_admission_log: one append-only row per admission and per reversal, written by the database
--     whichever path made the change. A member's mirrored pair logs once, on the RSVP.
--   * door_admit_seat(): the one atomic admission, used by the live scanner and by the sync.
--   * door_scans + door_sync_scan(): each offline scan lands once, by its own id, with its outcome.
--     A scan that cannot admit is kept for a manager with the reason, never dropped.
--   * door_open_reviews() and door_resolve_scan(): a manager reads and settles those, once.
--
-- Admission only. Nothing here reads or writes stamps, rewards, Zaps or the engagement ledger.
-- Lock order everywhere is RSVP, then ticket, so a roster mark and a scan cannot deadlock.
--
-- Additive and idempotent. ROLLBACK (the scanner falls back to its previous guarded update):
--   drop function if exists public.door_resolve_scan(uuid, uuid, uuid, boolean);
--   drop function if exists public.door_open_reviews(uuid);
--   drop function if exists public.door_sync_scan(uuid, uuid, text, uuid, timestamptz, uuid, text, boolean);
--   drop function if exists public.door_admit_seat(uuid, text, uuid, uuid, timestamptz);
--   drop trigger if exists trg_e_event_rsvps_log_admission on public.event_rsvps;
--   drop trigger if exists trg_e_event_tickets_log_admission on public.event_tickets;
--   drop function if exists public.log_admission();
--   drop table if exists public.event_admission_log;
--   drop trigger if exists trg_d_event_rsvps_mirror_admission on public.event_rsvps;
--   drop trigger if exists trg_c_event_rsvps_keep_admission on public.event_rsvps;
--   drop trigger if exists trg_c_event_tickets_keep_admission on public.event_tickets;
--   drop function if exists public.mirror_rsvp_admission();
--   drop function if exists public.keep_first_admission();
--   drop function if exists private.door_ticket_for_rsvp(uuid);
--   drop table if exists public.door_scans;
--   alter table public.event_rsvps drop column if exists attended_cleared_at;
--   alter table public.event_tickets drop column if exists attended_cleared_at;

begin;
set local lock_timeout = '3s';

create schema if not exists private;

alter table public.event_rsvps   add column if not exists attended_cleared_at timestamptz;
alter table public.event_tickets add column if not exists attended_cleared_at timestamptz;
comment on column public.event_rsvps.attended_cleared_at is
  'When an admission on this seat was last taken back. Written only by keep_first_admission().';
comment on column public.event_tickets.attended_cleared_at is
  'When an admission on this seat was last taken back. Written only by keep_first_admission().';

-- ── The first admission stands until it is taken back ───────────────────────────────────────────
create or replace function public.keep_first_admission()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.attended_cleared_at := null;
    return new;
  end if;
  new.attended_cleared_at := old.attended_cleared_at;
  if old.attended_at is not null and new.attended_at is not null then
    new.attended_at := old.attended_at;
    -- The marker may still be nulled by its own foreign key when that profile is deleted.
    if new.attended_by is not null then
      new.attended_by := old.attended_by;
    end if;
  elsif old.attended_at is not null and new.attended_at is null then
    new.attended_cleared_at := clock_timestamp();
  elsif new.attended_at <= old.attended_cleared_at then
    -- Admitted again after a reversal: never dated before it, so the newest time is always the truth.
    new.attended_at := clock_timestamp();
  end if;
  return new;
end;
$$;
revoke all on function public.keep_first_admission() from public, anon, authenticated;

drop trigger if exists trg_c_event_rsvps_keep_admission on public.event_rsvps;
create trigger trg_c_event_rsvps_keep_admission
  before insert or update on public.event_rsvps
  for each row execute function public.keep_first_admission();
drop trigger if exists trg_c_event_tickets_keep_admission on public.event_tickets;
create trigger trg_c_event_tickets_keep_admission
  before insert or update on public.event_tickets
  for each row execute function public.keep_first_admission();

-- ── Which ticket is the same person as an RSVP ──────────────────────────────────────────────────
create or replace function private.door_ticket_for_rsvp(_rsvp uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    r.from_ticket_id,
    (select t.id from public.event_tickets t
      where t.event_id = r.event_id
        and t.status = 'succeeded' and t.refunded_at is null
        and case when r.profile_id is not null
              then t.buyer_profile_id = r.profile_id
              else t.buyer_profile_id is null and lower(t.guest_email) = lower(r.guest_email) end
      order by t.created_at, t.id
      limit 1))
  from public.event_rsvps r where r.id = _rsvp;
$$;
revoke all on function private.door_ticket_for_rsvp(uuid) from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.door_ticket_for_rsvp(uuid) to service_role;

create or replace function public.mirror_rsvp_admission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.attended_at is not null then
    update public.event_tickets t
       set attended_at = new.attended_at, attended_by = new.attended_by
     where t.id = private.door_ticket_for_rsvp(new.id)
       and t.attended_at is null and t.status = 'succeeded' and t.refunded_at is null;
  else
    update public.event_tickets t
       set attended_at = null, attended_by = null
     where t.id = private.door_ticket_for_rsvp(new.id) and t.attended_at is not null;
  end if;
  return null;
end;
$$;
revoke all on function public.mirror_rsvp_admission() from public, anon, authenticated;

drop trigger if exists trg_d_event_rsvps_mirror_admission on public.event_rsvps;
create trigger trg_d_event_rsvps_mirror_admission
  after update on public.event_rsvps
  for each row
  when (new.profile_id is not null and (old.attended_at is null) <> (new.attended_at is null))
  execute function public.mirror_rsvp_admission();

-- ── What happened, kept ─────────────────────────────────────────────────────────────────────────
create table if not exists public.event_admission_log (
  id          bigint generated always as identity primary key,
  event_id    uuid not null references public.events(id) on delete cascade,
  seat_kind   text not null check (seat_kind in ('rsvp', 'ticket')),
  seat_id     uuid not null,
  type        text not null check (type in ('admitted', 'admission_reversed')),
  at          timestamptz not null,
  recorded_at timestamptz not null default clock_timestamp()
);
create index if not exists event_admission_log_event_idx on public.event_admission_log (event_id, id);
create index if not exists event_admission_log_seat_idx on public.event_admission_log (seat_kind, seat_id, id);
alter table public.event_admission_log enable row level security;
revoke all on table public.event_admission_log from public, anon, authenticated, service_role;
grant select on public.event_admission_log to service_role;
comment on table public.event_admission_log is
  'Append-only: each admission and each reversal at an event door, newest `at` wins per seat. `at` is when it happened, recorded_at when the server learned it. Written only by log_admission(). No seat foreign key: a refund deletes a minted RSVP and the visit still happened.';

create or replace function public.log_admission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The ticket half of a member's pair is written by the mirror trigger and is the same visit.
  if tg_table_name = 'event_tickets' and pg_trigger_depth() > 1 then return null; end if;
  if new.attended_at is not null then
    insert into public.event_admission_log (event_id, seat_kind, seat_id, type, at)
    values (new.event_id, tg_argv[0], new.id, 'admitted', new.attended_at);
  else
    insert into public.event_admission_log (event_id, seat_kind, seat_id, type, at)
    values (new.event_id, tg_argv[0], new.id, 'admission_reversed', new.attended_cleared_at);
  end if;
  return null;
end;
$$;
revoke all on function public.log_admission() from public, anon, authenticated;

drop trigger if exists trg_e_event_rsvps_log_admission on public.event_rsvps;
create trigger trg_e_event_rsvps_log_admission
  after update on public.event_rsvps
  for each row when ((old.attended_at is null) <> (new.attended_at is null))
  execute function public.log_admission('rsvp');
drop trigger if exists trg_e_event_tickets_log_admission on public.event_tickets;
create trigger trg_e_event_tickets_log_admission
  after update on public.event_tickets
  for each row when ((old.attended_at is null) <> (new.attended_at is null))
  execute function public.log_admission('ticket');

-- ── The one admission ───────────────────────────────────────────────────────────────────────────
-- Returns { outcome: admitted | duplicate | refused, reason?, at? }.
create or replace function public.door_admit_seat(
  _event uuid, _kind text, _seat uuid, _by uuid, _at timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rsvp   uuid;
  v_ticket uuid;
  r        public.event_rsvps%rowtype;
  t        public.event_tickets%rowtype;
  v_cancelled boolean;
  v_seen   timestamptz;
  v_at     timestamptz := least(coalesce(_at, now()), now());
begin
  if _event is null or _seat is null or _by is null or _kind not in ('rsvp', 'ticket') then
    return jsonb_build_object('outcome', 'refused', 'reason', 'not_valid');
  end if;

  -- Holds off a cancellation until this admission is written, and waits for one already in flight.
  select coalesce(e.is_cancelled, false) into v_cancelled from public.events e where e.id = _event for share;
  if v_cancelled is null then return jsonb_build_object('outcome', 'refused', 'reason', 'not_valid'); end if;

  if _kind = 'rsvp' then
    v_rsvp := _seat;
    v_ticket := private.door_ticket_for_rsvp(_seat);
  else
    v_ticket := _seat;
    select x.id into v_rsvp
      from public.event_tickets k
      join public.event_rsvps x on x.event_id = k.event_id
       and (x.from_ticket_id = k.id
            or (k.buyer_profile_id is not null and x.profile_id = k.buyer_profile_id)
            or (k.buyer_profile_id is null and x.profile_id is null and lower(x.guest_email) = lower(k.guest_email)))
     where k.id = _seat and private.door_ticket_for_rsvp(x.id) = k.id
     order by (x.from_ticket_id = k.id) desc nulls last
     limit 1;
  end if;

  if v_rsvp is not null then
    select * into r from public.event_rsvps x where x.id = v_rsvp and x.event_id = _event for update;
  end if;
  if v_ticket is not null then
    select * into t from public.event_tickets x where x.id = v_ticket and x.event_id = _event for update;
  end if;
  if r.id is null and t.id is null then
    return jsonb_build_object('outcome', 'refused', 'reason', 'not_valid');
  end if;

  if v_cancelled then
    return jsonb_build_object('outcome', 'refused', 'reason', 'event_cancelled');
  elsif t.id is not null then
    if t.status <> 'succeeded' or t.refunded_at is not null then
      return jsonb_build_object('outcome', 'refused', 'reason', 'not_valid');
    end if;
  elsif r.approval_status = 'pending' then
    return jsonb_build_object('outcome', 'refused', 'reason', 'pending');
  elsif r.status = 'waitlist' then
    return jsonb_build_object('outcome', 'refused', 'reason', 'waitlist');
  elsif r.status <> 'going' then
    return jsonb_build_object('outcome', 'refused', 'reason', 'not_valid');
  end if;

  v_seen := least(t.attended_at, r.attended_at);
  if v_seen is not null then
    return jsonb_build_object('outcome', 'duplicate', 'at', v_seen);
  end if;

  -- A member's RSVP row is the one the roster shows; the mirror trigger marks their ticket with it.
  if r.id is not null and (t.id is null or r.profile_id is not null) then
    update public.event_rsvps x set attended_at = v_at, attended_by = _by where x.id = r.id
    returning x.attended_at into v_at;
  end if;
  if t.id is not null then
    update public.event_tickets x set attended_at = v_at, attended_by = _by
     where x.id = t.id and x.attended_at is null
    returning x.attended_at into v_seen;
    v_at := coalesce(v_seen, v_at);
  end if;
  return jsonb_build_object('outcome', 'admitted', 'at', v_at);
end;
$$;
revoke all on function public.door_admit_seat(uuid, text, uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.door_admit_seat(uuid, text, uuid, uuid, timestamptz) to service_role;
comment on function public.door_admit_seat(uuid, text, uuid, uuid, timestamptz) is
  'Admit one person once at an event door, whichever of their passes was shown. service_role only; the caller gates the manager first.';

-- ── The record of offline scans ─────────────────────────────────────────────────────────────────
create table if not exists public.door_scans (
  id          uuid primary key,
  event_id    uuid not null references public.events(id) on delete cascade,
  seat_kind   text not null check (seat_kind in ('rsvp', 'ticket')),
  seat_id     uuid not null,
  scanned_by  uuid references public.profiles(id) on delete set null,
  scanned_at  timestamptz not null,
  received_at timestamptz not null default now(),
  outcome     text not null check (outcome in ('admitted', 'duplicate', 'review')),
  reason      text,
  first_at    timestamptz,
  resolution  text check (resolution in ('admitted', 'duplicate', 'dismissed')),
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz
);
create index if not exists door_scans_event_idx on public.door_scans (event_id, received_at);
create index if not exists door_scans_scanned_by_idx on public.door_scans (scanned_by) where scanned_by is not null;
create index if not exists door_scans_resolved_by_idx on public.door_scans (resolved_by) where resolved_by is not null;
-- One open question per ticket per scanner, so repeated syncs cannot flood a manager.
create unique index if not exists door_scans_open_review_idx
  on public.door_scans (event_id, seat_kind, seat_id, scanned_by)
  where outcome = 'review' and resolved_at is null;
alter table public.door_scans enable row level security;
revoke all on table public.door_scans from public, anon, authenticated;
grant all on public.door_scans to service_role;
comment on table public.door_scans is
  'Door scans taken with no connection and sent later: one row per scan id, with what the server decided. Service role only.';

-- _hold: the caller no longer runs this door, so the scan is kept and never admits by itself.
create or replace function public.door_sync_scan(
  _scan uuid, _event uuid, _kind text, _seat uuid, _scanned_at timestamptz, _by uuid,
  _hold text default null, _owes boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s        public.door_scans%rowtype;
  v_at     timestamptz := least(coalesce(_scanned_at, now()), now());
  v_seen   timestamptz;
  v_clear  timestamptz;
  v_moved  timestamptz;
  v_res    jsonb;
  v_outcome text := 'review';
  v_reason text;
  v_first  timestamptz;
  v_pair   uuid;
begin
  -- The same scan sent twice, or by two tabs at once, is decided once.
  perform pg_advisory_xact_lock(hashtextextended('door_scan:' || _scan::text, 0));
  select * into s from public.door_scans d where d.id = _scan;
  if found then
    if s.event_id <> _event or s.seat_id <> _seat or s.seat_kind <> _kind or s.scanned_by is distinct from _by then
      return jsonb_build_object('outcome', 'conflict');
    end if;
    return jsonb_build_object('outcome', s.outcome, 'reason', s.reason, 'at', s.first_at, 'replay', true);
  end if;

  if _hold is not null then
    v_reason := _hold;
  else
    -- Lock in the shared order (event, RSVP, ticket) and read what happened to the seat since the scan.
    perform 1 from public.events e where e.id = _event for share;
    if _kind = 'rsvp' then
      select x.attended_at, x.attended_cleared_at into v_seen, v_clear
        from public.event_rsvps x where x.id = _seat and x.event_id = _event for update;
      v_pair := private.door_ticket_for_rsvp(_seat);
      select least(v_seen, x.attended_at), greatest(v_clear, x.attended_cleared_at), x.transferred_at
        into v_seen, v_clear, v_moved
        from public.event_tickets x where x.id = v_pair and x.event_id = _event for update;
      if not found then
        select x.attended_at, x.attended_cleared_at into v_seen, v_clear
          from public.event_rsvps x where x.id = _seat and x.event_id = _event;
      end if;
    else
      select x.id into v_pair from public.event_rsvps x
        join public.event_tickets k on k.id = _seat and k.event_id = x.event_id
       where (x.from_ticket_id = k.id
              or (k.buyer_profile_id is not null and x.profile_id = k.buyer_profile_id)
              or (k.buyer_profile_id is null and x.profile_id is null and lower(x.guest_email) = lower(k.guest_email)))
         and private.door_ticket_for_rsvp(x.id) = k.id
       limit 1;
      perform 1 from public.event_rsvps x where x.id = v_pair for update;
      select x.attended_at, x.attended_cleared_at, x.transferred_at into v_seen, v_clear, v_moved
        from public.event_tickets x where x.id = _seat and x.event_id = _event for update;
      select least(v_seen, x.attended_at), greatest(v_clear, x.attended_cleared_at) into v_seen, v_clear
        from (select 1) one left join public.event_rsvps x on x.id = v_pair;
    end if;

    if v_seen is null and v_moved > v_at then
      v_reason := 'ticket_transferred';
    elsif v_seen is null and v_clear > v_at then
      v_reason := 'admission_reversed';
    elsif v_seen is null and _owes then
      v_reason := 'owes';
    else
      v_res := public.door_admit_seat(_event, _kind, _seat, _by, v_at);
      if v_res ->> 'outcome' = 'refused' then
        v_reason := v_res ->> 'reason';
      else
        v_outcome := v_res ->> 'outcome';
        v_first := (v_res ->> 'at')::timestamptz;
      end if;
    end if;
  end if;

  insert into public.door_scans (id, event_id, seat_kind, seat_id, scanned_by, scanned_at, outcome, reason, first_at)
  values (_scan, _event, _kind, _seat, _by, v_at, v_outcome, v_reason, v_first)
  on conflict (event_id, seat_kind, seat_id, scanned_by) where outcome = 'review' and resolved_at is null do nothing;
  return jsonb_build_object('outcome', v_outcome, 'reason', v_reason, 'at', v_first);
end;
$$;
revoke all on function public.door_sync_scan(uuid, uuid, text, uuid, timestamptz, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.door_sync_scan(uuid, uuid, text, uuid, timestamptz, uuid, text, boolean) to service_role;

create or replace function public.door_open_reviews(_event uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', d.id, 'seatKind', d.seat_kind, 'seatId', d.seat_id, 'scannedAt', d.scanned_at,
      'reason', d.reason, 'scannedBy', coalesce(p.display_name, 'A door helper')) order by d.scanned_at, d.id), '[]'::jsonb)
    from (select * from public.door_scans x
           where x.event_id = _event and x.outcome = 'review' and x.resolved_at is null
           order by x.scanned_at, x.id limit 200) d
    left join public.profiles p on p.id = d.scanned_by;
$$;
revoke all on function public.door_open_reviews(uuid) from public, anon, authenticated;
grant execute on function public.door_open_reviews(uuid) to service_role;

-- A manager settles one held scan. Admitting still goes through door_admit_seat, so a cancelled ticket
-- stays refused and the question stays open for them to dismiss.
create or replace function public.door_resolve_scan(_scan uuid, _event uuid, _by uuid, _admit boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s     public.door_scans%rowtype;
  v_res jsonb;
  v_resolution text := 'dismissed';
begin
  select * into s from public.door_scans d
   where d.id = _scan and d.event_id = _event and d.outcome = 'review' for update;
  if not found or _by is null then return jsonb_build_object('outcome', 'unknown'); end if;
  if s.resolved_at is not null then return jsonb_build_object('outcome', 'already', 'resolution', s.resolution); end if;
  if _admit then
    v_res := public.door_admit_seat(_event, s.seat_kind, s.seat_id, _by, s.scanned_at);
    if v_res ->> 'outcome' = 'refused' then return v_res; end if;
    v_resolution := v_res ->> 'outcome';
  end if;
  update public.door_scans d set resolution = v_resolution, resolved_by = _by, resolved_at = now() where d.id = _scan;
  return jsonb_build_object('outcome', v_resolution, 'at', v_res ->> 'at');
end;
$$;
revoke all on function public.door_resolve_scan(uuid, uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.door_resolve_scan(uuid, uuid, uuid, boolean) to service_role;

commit;
