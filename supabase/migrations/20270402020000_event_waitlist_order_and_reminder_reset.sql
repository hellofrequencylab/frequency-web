-- Events: a fair waitlist, one release per guest seat, and reminders that follow a moved date.
--
-- 1. WAITLIST ORDER. Promotion took the oldest `created_at`, and an RSVP row keeps its created_at
--    for life. Somebody who held the last seat, gave it back and rejoined therefore landed at the
--    FRONT of the queue, ahead of people who had been waiting the whole time. `waitlisted_at` is
--    when this row last joined the queue. A trigger owns it, so a client cannot choose its place.
-- 2. ONE RELEASE PER GUEST SEAT. release_guest_seat resolved the token, then updated by id. Two
--    clicks at once both resolved the token before either cleared it, both were told "released",
--    and the caller ran a promotion for each. The update now lands only while the token is still
--    the one presented, so the second click gets null, the same answer a dead link gets.
-- 3. REMINDERS FOLLOW THE DATE. The reminder_*_sent_at stamps mean "sent for the date the event
--    had". Moving the event left them set, so the new date got no reminder. A moved start clears
--    them, whichever editor moved it. The one-week note has a day-wide window, so it is cleared
--    only by a move of a day or more: nudging the start by minutes must not send it again.
--
-- Additive and idempotent. ROLLBACK: drop trigger trg_events_reset_reminders on public.events;
-- drop trigger trg_z_event_rsvps_waitlisted_at on public.event_rsvps; drop their two functions;
-- alter table public.event_rsvps drop column waitlisted_at; and re-run release_guest_seat from
-- 20270345004200_guest_seat_token.sql. lib/events/capacity.ts falls back to created_at without it.

begin;

alter table public.event_rsvps add column if not exists waitlisted_at timestamptz;

comment on column public.event_rsvps.waitlisted_at is
  'When this row last joined the waitlist, NULL when it is not on it. Written only by trg_z_event_rsvps_waitlisted_at. Promotion takes the oldest.';

create or replace function public.stamp_event_rsvp_waitlisted_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from 'waitlist' then
    new.waitlisted_at := null;
  elsif tg_op = 'UPDATE' and old.status = 'waitlist' then
    -- Still waiting: the place in the queue does not move, whatever the client sent.
    new.waitlisted_at := coalesce(old.waitlisted_at, old.created_at);
  else
    new.waitlisted_at := clock_timestamp();
  end if;
  return new;
end;
$$;

revoke all on function public.stamp_event_rsvp_waitlisted_at() from public, anon, authenticated;

-- Everybody already waiting keeps the order they have today.
update public.event_rsvps
   set waitlisted_at = created_at
 where status = 'waitlist' and waitlisted_at is null;

-- Named to sort AFTER trg_enforce_event_rsvp_capacity, which is what turns 'going' into 'waitlist'.
drop trigger if exists trg_z_event_rsvps_waitlisted_at on public.event_rsvps;
create trigger trg_z_event_rsvps_waitlisted_at
  before insert or update on public.event_rsvps
  for each row execute function public.stamp_event_rsvp_waitlisted_at();

create index if not exists event_rsvps_waitlist_order_idx
  on public.event_rsvps (event_id, waitlisted_at, created_at)
  where status = 'waitlist';

create or replace function public.release_guest_seat(p_token uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rsvp_id  uuid := private.guest_seat_for_token(p_token);
  v_event_id uuid;
begin
  if v_rsvp_id is null then
    return null;
  end if;

  update public.event_rsvps
     set status = 'not_going',
         plus_ones = 0,
         seat_token_hash = null
   where id = v_rsvp_id
     and seat_token_hash = encode(extensions.digest(p_token::text, 'sha256'), 'hex')
  returning event_id into v_event_id;

  return v_event_id;
end;
$$;

revoke execute on function public.release_guest_seat(uuid) from public, anon, authenticated;
grant  execute on function public.release_guest_seat(uuid) to anon, authenticated, service_role;

create or replace function public.reset_event_reminders_on_move()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_far boolean := abs(extract(epoch from (new.starts_at - old.starts_at))) >= 86400;
begin
  -- SKIP LOCKED: an RSVP write holds its own row and then waits for this event row (the capacity
  -- trigger), so waiting for that row here would be a deadlock.
  update public.event_rsvps r
     set reminder_24h_sent_at = null,
         reminder_2h_sent_at  = null,
         reminder_7d_sent_at  = case when v_far then null else r.reminder_7d_sent_at end
   where r.id in (
     select x.id from public.event_rsvps x
      where x.event_id = new.id
        and (x.reminder_24h_sent_at is not null or x.reminder_2h_sent_at is not null
             or (v_far and x.reminder_7d_sent_at is not null))
      for update skip locked);

  update public.event_tickets t
     set reminder_24h_sent_at = null,
         reminder_2h_sent_at  = null,
         reminder_7d_sent_at  = case when v_far then null else t.reminder_7d_sent_at end
   where t.id in (
     select x.id from public.event_tickets x
      where x.event_id = new.id
        and (x.reminder_24h_sent_at is not null or x.reminder_2h_sent_at is not null
             or (v_far and x.reminder_7d_sent_at is not null))
      for update skip locked);
  return null;
end;
$$;

revoke all on function public.reset_event_reminders_on_move() from public, anon, authenticated;

drop trigger if exists trg_events_reset_reminders on public.events;
create trigger trg_events_reset_reminders
  after update on public.events
  for each row
  when (old.starts_at is distinct from new.starts_at or old.time_zone is distinct from new.time_zone)
  execute function public.reset_event_reminders_on_move();

commit;
