-- Opt-in link from a member booking to an attended occurrence. The host Space owns the
-- appointment. A seat reference is never accepted from the browser or used as a payment.
alter table public.space_bookings
  add column if not exists visit_event_id uuid;

-- A paid admission can mirror its time onto the RSVP. Only its current ticket can
-- authorize the visit in that case. A refund must not fall through to the RSVP.
create or replace function public.booking_visit_choices(p_space uuid, p_member uuid)
returns table(event_id uuid, title text, event_day date)
language sql stable security invoker set search_path = '' as $$
  select e.id, e.title::text, (e.starts_at at time zone 'UTC')::date
  from public.events e
  where e.host_space_id = p_space and e.status = 'published' and not coalesce(e.is_cancelled, false)
    and e.removed_at is null and e.starts_at is not null
    and (exists (select 1 from public.event_rsvps r where r.event_id = e.id and r.profile_id = p_member
        and r.status = 'going' and r.approval_status in ('approved','none') and r.attended_at <= now()
      and r.from_ticket_id is null
      and not exists (select 1 from public.event_tickets paired
        where paired.event_id = r.event_id and paired.buyer_profile_id = r.profile_id
          and paired.attended_at is not null))
      or exists (select 1 from public.event_tickets t where t.event_id = e.id and t.buyer_profile_id = p_member
        and t.status = 'succeeded' and t.refunded_at is null and t.attended_at <= now()))
    and not exists (select 1 from public.space_bookings b where b.space_id = p_space
        and b.member_profile_id = p_member and b.visit_event_id = e.id and b.status in ('pending','confirmed'))
  order by e.starts_at desc, e.id limit 20
$$;
revoke execute on function public.booking_visit_choices(uuid,uuid) from public, anon, authenticated;
grant execute on function public.booking_visit_choices(uuid,uuid) to service_role;

create or replace function public.space_booking_bind_visit()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  -- Only the occurrence is stored on the readable appointment. Raw registration IDs stay with Events.
  if new.rescheduled_from is not null then
    -- A replacement keeps the history of an already authorized appointment even when a
    -- past event was later retired. It may never adopt another member's attendance.
    -- Keep the payment attached to the active appointment, including for a move
    -- without an attendance link. A move cannot pay for a different service.
    select b.visit_event_id, b.order_id, b.product_id
      into new.visit_event_id, new.order_id, new.product_id
      from public.space_bookings b where b.id = new.rescheduled_from
        and b.space_id = new.space_id and b.member_profile_id is not distinct from new.member_profile_id
        and b.service_type_id is not distinct from new.service_type_id
        and b.status = 'confirmed' for update;
    if not found then raise exception 'Original booking unavailable' using errcode='FQ410'; end if;
    if new.order_id is not null then
      perform 1 from public.commerce_orders o
        where o.id=new.order_id and o.status in ('paid','fulfilled') for share;
      if not found then raise exception 'Payment unavailable' using errcode='FQ410'; end if;
    end if;
    return new;
  end if;
  if new.visit_event_id is null then return new; end if;
  perform 1 from public.events e where e.id = new.visit_event_id and e.host_space_id = new.space_id
    and e.status = 'published' and not coalesce(e.is_cancelled,false)
    and e.removed_at is null and e.starts_at is not null for share;
  if not found or new.member_profile_id is null then
    raise exception 'Visit unavailable' using errcode='FQ410';
  end if;
  perform 1 from public.event_rsvps r
    where r.event_id = new.visit_event_id and r.profile_id = new.member_profile_id and r.status = 'going'
      and r.approval_status in ('approved','none') and r.attended_at <= now()
      and r.from_ticket_id is null
      and not exists (select 1 from public.event_tickets paired
        where paired.event_id = r.event_id and paired.buyer_profile_id = r.profile_id
          and paired.attended_at is not null)
    order by r.attended_at desc, r.id limit 1 for share;
  if not found then
    perform 1 from public.event_tickets t
      where t.event_id = new.visit_event_id and t.buyer_profile_id = new.member_profile_id
        and t.status = 'succeeded' and t.refunded_at is null and t.attended_at <= now()
      order by t.attended_at desc, t.id limit 1 for share;
    if not found then raise exception 'Visit unavailable' using errcode='FQ410'; end if;
  end if;
  return new;
end
$$;
revoke execute on function public.space_booking_bind_visit() from public, anon, authenticated;
drop trigger if exists space_booking_bind_visit on public.space_bookings;
create trigger space_booking_bind_visit before insert on public.space_bookings
  for each row execute function public.space_booking_bind_visit();

-- BOOK-004 chains allow the replacement to be placed first. Different chains, including
-- two tabs choosing different services, cannot reserve the same attendee's visit twice.
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid='public.space_bookings'::regclass
      and conname='space_bookings_one_follow_up') then
    alter table public.space_bookings add constraint space_bookings_one_follow_up
      exclude using gist (space_id with =, member_profile_id with =, visit_event_id with =, chain_id with <>)
      where (visit_event_id is not null and status in ('confirmed','pending'));
  end if;
end $$;
create unique index if not exists space_bookings_one_visit_replacement
  on public.space_bookings(rescheduled_from)
  where visit_event_id is not null and rescheduled_from is not null and status in ('confirmed','pending');


-- A successful move must release the original in the same transaction. A second tab
-- will see a cancelled original after the FOR UPDATE lock above. Guest moves have a
-- separate token transfer protocol and do not use this member-only transition.
create or replace function public.finish_member_booking_move()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.status is distinct from 'confirmed' then
    raise exception 'Replacement must be confirmed' using errcode='FQ410';
  end if;
  -- Order readers expect one row. Clear only the superseded link, atomically
  -- with the replacement. A failure rolls back both changes.
  update public.space_bookings set status='cancelled', cancelled_at=now(), order_id=null
    where id=new.rescheduled_from and space_id=new.space_id and member_profile_id=new.member_profile_id
      and status='confirmed';
  if not found then raise exception 'Original booking unavailable' using errcode='FQ410'; end if;
  return new;
end
$$;
revoke execute on function public.finish_member_booking_move() from public, anon, authenticated;
drop trigger if exists finish_member_booking_move on public.space_bookings;
create trigger finish_member_booking_move after insert on public.space_bookings
  for each row when (new.rescheduled_from is not null and new.member_profile_id is not null)
  execute function public.finish_member_booking_move();
