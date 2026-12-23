-- Reversing admission removes the referral, never the appointment or its payment.
-- The audit stores only identifiers already on the booking. Re-admission requires
-- a new explicit selection, and a second valid seat keeps the current link.
begin;
create table if not exists public.booking_visit_reversals (
  booking_id uuid not null,
  event_id uuid not null,
  source text not null check (source in ('event_rsvps','event_tickets')),
  detached_at timestamptz not null default clock_timestamp(),
  primary key (booking_id, event_id)
);
alter table public.booking_visit_reversals enable row level security;
revoke all on public.booking_visit_reversals from public, anon, authenticated, service_role;
grant select on public.booking_visit_reversals to service_role;

-- A host can clear a door mark without having full access to bookings.
-- This trigger has no caller-supplied arguments, and can only detach OLD's link.
create or replace function public.detach_reversed_booking_visit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  person uuid;
  occurrence uuid := old.event_id;
begin
  if tg_table_schema <> 'public' or tg_table_name not in ('event_rsvps', 'event_tickets') then
    raise exception 'Invalid admission source';
  end if;
  if tg_table_name = 'event_rsvps' then
    person := old.profile_id;
    if tg_op = 'UPDATE' and new.profile_id = person and new.event_id = occurrence
        and new.attended_at <= now() and new.status = 'going' and new.approval_status in ('approved','none')
        and new.from_ticket_id is not distinct from old.from_ticket_id then return null; end if;
  else
    person := old.buyer_profile_id;
    if tg_op = 'UPDATE' and new.buyer_profile_id = person and new.event_id = occurrence
        and new.attended_at <= now() and new.status = 'succeeded' and new.refunded_at is null then return null; end if;
  end if;
  if person is null then return null; end if;

  -- Inserts hold a SHARE lock on the admission. A move locks the original first.
  -- Wait on that booking *before* the fresh read so a concurrent replacement
  -- committed during the wait is also detached. Never modify another member.
  perform 1 from public.space_bookings b
    where b.member_profile_id = person and b.visit_event_id = occurrence
    order by b.id for update;

  if exists (select 1 from public.event_tickets t
      where t.event_id = occurrence and t.buyer_profile_id = person and t.status = 'succeeded'
        and t.refunded_at is null and t.attended_at <= now())
    or exists (select 1 from public.event_rsvps r
      where r.event_id = occurrence and r.profile_id = person and r.status = 'going'
        and r.approval_status in ('approved','none') and r.from_ticket_id is null and r.attended_at <= now()
        and not exists (select 1 from public.event_tickets t where t.event_id = occurrence
          and t.buyer_profile_id = person and t.attended_at is not null))
    then return null;
  end if;

  with detached as (
    update public.space_bookings set visit_event_id = null
      where member_profile_id = person and visit_event_id = occurrence
      returning id
  )
  insert into public.booking_visit_reversals (booking_id, event_id, source)
    select id, occurrence, tg_table_name from detached on conflict do nothing;
  return null;
end $$;
revoke all on function public.detach_reversed_booking_visit() from public, anon, authenticated, service_role;

-- Run after the door has mirrored a cleared RSVP onto its ticket.
drop trigger if exists trg_z_reverse_visit on public.event_rsvps;
create trigger trg_z_reverse_visit after update or delete on public.event_rsvps
  for each row when (old.attended_at is not null) execute function public.detach_reversed_booking_visit();
drop trigger if exists trg_z_reverse_visit on public.event_tickets;
create trigger trg_z_reverse_visit after update or delete on public.event_tickets
  for each row when (old.attended_at is not null) execute function public.detach_reversed_booking_visit();
commit;
