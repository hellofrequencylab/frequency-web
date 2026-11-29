-- COMP TICKETS AND TICKET TRANSFERS (LIVE-2571). Owner ruling 2026-11-29: "Build both in one SQL PR".
--
-- ── THE TWO GAPS ────────────────────────────────────────────────────────────────────────────────
--
-- 1. A host could not give someone a ticket. `event_tickets.amount_cents` has carried CHECK (> 0)
--    since 20260609020000, so a zero-amount row raised, and the only way onto a ticketed event's
--    guest list was to pay. A comp is a real seat with no money in it.
--
-- 2. A host could not move a ticket to someone else. One pair of columns (buyer_profile_id,
--    guest_email) is both WHO PAID and WHO HOLDS THE SEAT. Overwriting them to move the seat would
--    lose the payer, and the payer is who a refund goes back to and who a refund notice tells.
--
-- ── WHAT THIS FILE DOES ─────────────────────────────────────────────────────────────────────────
--
-- Columns on event_tickets, all nullable, all additive:
--   · comped_at, comped_by            a host gave this ticket; it carries no money.
--   · paid_by_profile_id, paid_by_email  the ORIGINAL buyer, written once, on the first transfer.
--                                     Null means "the holder columns are still the payer".
--   · transferred_at, transferred_by  the latest transfer.
--
-- The amount check becomes: amount_cents > 0, OR amount_cents = 0 on a comped row. A paid ticket
-- still cannot be zero, so no checkout path can write a free "sale".
--
-- Three service-role-only functions. The app re-checks the caller as host, cohost or staff before
-- it calls any of them (app/(main)/events/[slug]/manage/attendance-actions.ts), the same posture
-- as the attended mark and the resend beside it.
--   · comp_ticket_atomic       a succeeded, zero-amount ticket for an address, taken against the
--                              tier's quantity under the same advisory lock reserve_ticket_atomic
--                              takes, so a comp cannot oversell a tier. It bumps `sold` (refund
--                              gives it back) and mints the seat through record_ticket_seat.
--   · release_comp_ticket      takes a comp back: flips it to refunded, gives the tier its
--                              quantity back, releases the seat it minted. Never touches a paid row
--                              (a paid ticket goes back through Stripe and refund_ticket_atomic).
--   · transfer_ticket_atomic   moves a live, not-yet-attended ticket to a new holder: keeps the
--                              payer in paid_by_*, releases the seat the ticket minted, rewrites
--                              the holder, clears the reminder stamps so the new holder gets them,
--                              and mints the new seat.
--
-- An address resolves to a member when an auth user owns it (the same proof claim_guest_rsvps
-- uses), else the ticket is a guest ticket under that address, which claim-on-sign-in already
-- picks up when that person signs in.
--
-- NOT HERE: partial refunds (parked by owner 2026-11-28), splitting a multi-seat ticket (a transfer
-- moves the whole row), and any email. The app sends the existing ticket receipt to the new holder.
--
-- House style: additive and idempotent; SECURITY DEFINER with a pinned search_path; execute revoked
-- from public, anon and authenticated by name, granted to service_role. No em or en dashes.
-- pgTAP: supabase/tests/comp_ticket_transfer.test.sql.

begin;

alter table public.event_tickets
  add column if not exists comped_at          timestamptz,
  add column if not exists comped_by          uuid references public.profiles(id) on delete set null,
  add column if not exists paid_by_profile_id uuid references public.profiles(id) on delete set null,
  add column if not exists paid_by_email      text,
  add column if not exists transferred_at     timestamptz,
  add column if not exists transferred_by     uuid references public.profiles(id) on delete set null;

-- Partial indexes so a profile delete does not scan event_tickets for these
-- nullable attribution keys (check:fk-indexes).
create index if not exists event_tickets_comped_by_idx
  on public.event_tickets (comped_by) where comped_by is not null;
create index if not exists event_tickets_paid_by_profile_id_idx
  on public.event_tickets (paid_by_profile_id) where paid_by_profile_id is not null;
create index if not exists event_tickets_transferred_by_idx
  on public.event_tickets (transferred_by) where transferred_by is not null;

alter table public.event_tickets drop constraint if exists event_tickets_amount_cents_check;
alter table public.event_tickets
  add constraint event_tickets_amount_cents_check
  check (amount_cents > 0 or (amount_cents = 0 and comped_at is not null));

comment on column public.event_tickets.comped_at is
  'LIVE-2571: a host gave this ticket. The only state in which amount_cents may be 0.';
comment on column public.event_tickets.paid_by_profile_id is
  'LIVE-2571: the original buyer, written on the first transfer. Null = buyer_profile_id/guest_email are still the payer.';
comment on column public.event_tickets.paid_by_email is
  'LIVE-2571: the original guest buyer''s address, written on the first transfer.';

-- ── Who an address is ──────────────────────────────────────────────────────────────────────────
-- Not a function of its own: two lines in each caller, so there is no new public helper to grant.

-- ── comp_ticket_atomic ─────────────────────────────────────────────────────────────────────────
create or replace function public.comp_ticket_atomic(
  _event_id uuid,
  _tier_id  uuid,
  _email    text,
  _qty      integer,
  _by       uuid
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email     text := nullif(lower(btrim(coalesce(_email, ''))), '');
  v_profile   uuid;
  v_quantity  integer;
  v_committed integer;
  v_ticket    uuid;
begin
  if _qty is null or _qty < 1 or _qty > 10 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_qty');
  end if;
  if v_email is null or length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('ok', false, 'reason', 'invalid_email');
  end if;
  if not exists (select 1 from public.events e where e.id = _event_id and coalesce(e.is_cancelled, false) = false) then
    return jsonb_build_object('ok', false, 'reason', 'no_event');
  end if;

  select p.id into v_profile
    from public.profiles p
    join auth.users u on u.id = p.auth_user_id
   where lower(u.email) = v_email
   limit 1;

  if _tier_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(_tier_id::text, 0));
    select tt.quantity into v_quantity
      from public.event_ticket_types tt
     where tt.id = _tier_id and tt.event_id = _event_id;
    if not found then
      return jsonb_build_object('ok', false, 'reason', 'no_tier');
    end if;
    if v_quantity is not null then
      select coalesce(sum(t.qty), 0) into v_committed
        from public.event_tickets t
       where t.ticket_type_id = _tier_id
         and (t.status = 'succeeded'
              or (t.status = 'pending'
                  and (t.created_at > now() - interval '30 minutes'
                       or t.payment_processing_at > now() - interval '7 days')));
      if v_committed + _qty > v_quantity then
        return jsonb_build_object('ok', false, 'reason', 'sold_out');
      end if;
    end if;
  end if;

  insert into public.event_tickets
    (event_id, buyer_profile_id, guest_email, ticket_type_id, qty, amount_cents, platform_fee_cents,
     currency, status, succeeded_at, comped_at, comped_by)
  values
    (_event_id, v_profile, case when v_profile is null then v_email end, _tier_id, _qty, 0, 0,
     'usd', 'succeeded', now(), now(), _by)
  returning id into v_ticket;

  if _tier_id is not null then
    update public.event_ticket_types set sold = coalesce(sold, 0) + _qty where id = _tier_id;
  end if;

  perform public.record_ticket_seat(v_ticket);

  return jsonb_build_object('ok', true, 'ticket_id', v_ticket, 'profile_id', v_profile,
                            'guest_email', case when v_profile is null then v_email end);
end;
$$;

revoke execute on function public.comp_ticket_atomic(uuid, uuid, text, integer, uuid) from public, anon, authenticated;
grant execute on function public.comp_ticket_atomic(uuid, uuid, text, integer, uuid) to service_role;

-- ── release_comp_ticket ────────────────────────────────────────────────────────────────────────
create or replace function public.release_comp_ticket(_ticket_id uuid, _event_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tier uuid;
  v_qty  integer;
begin
  update public.event_tickets t
     set status = 'refunded', refunded_at = now()
   where t.id = _ticket_id
     and t.event_id = _event_id
     and t.comped_at is not null
     and t.status = 'succeeded'
     and t.refunded_at is null
  returning t.ticket_type_id, coalesce(t.qty, 1) into v_tier, v_qty;

  if not found then
    return false;
  end if;

  if v_tier is not null then
    update public.event_ticket_types set sold = greatest(0, coalesce(sold, 0) - v_qty) where id = v_tier;
  end if;

  delete from public.event_rsvps r where r.from_ticket_id = _ticket_id;
  return true;
end;
$$;

revoke execute on function public.release_comp_ticket(uuid, uuid) from public, anon, authenticated;
grant execute on function public.release_comp_ticket(uuid, uuid) to service_role;

-- ── transfer_ticket_atomic ─────────────────────────────────────────────────────────────────────
create or replace function public.transfer_ticket_atomic(
  _ticket_id uuid,
  _event_id  uuid,
  _email     text,
  _by        uuid
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email   text := nullif(lower(btrim(coalesce(_email, ''))), '');
  v_profile uuid;
  v_row     record;
begin
  if v_email is null or length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('ok', false, 'reason', 'invalid_email');
  end if;

  select t.id, t.buyer_profile_id, lower(t.guest_email) as guest_email, t.status, t.refunded_at,
         t.attended_at, t.transferred_at
    into v_row
    from public.event_tickets t
   where t.id = _ticket_id and t.event_id = _event_id
   for update;

  if not found or v_row.status <> 'succeeded' or v_row.refunded_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v_row.attended_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'attended');
  end if;

  select p.id into v_profile
    from public.profiles p
    join auth.users u on u.id = p.auth_user_id
   where lower(u.email) = v_email
   limit 1;

  if (v_profile is not null and v_profile = v_row.buyer_profile_id)
     or (v_profile is null and v_row.buyer_profile_id is null and v_email = v_row.guest_email) then
    return jsonb_build_object('ok', false, 'reason', 'same_holder');
  end if;

  delete from public.event_rsvps r where r.from_ticket_id = _ticket_id;

  update public.event_tickets t
     set paid_by_profile_id   = case when t.transferred_at is null then t.buyer_profile_id else t.paid_by_profile_id end,
         paid_by_email        = case when t.transferred_at is null then t.guest_email else t.paid_by_email end,
         buyer_profile_id     = v_profile,
         guest_email          = case when v_profile is null then v_email end,
         transferred_at       = now(),
         transferred_by       = _by,
         reminder_7d_sent_at  = null,
         reminder_24h_sent_at = null,
         reminder_2h_sent_at  = null
   where t.id = _ticket_id;

  perform public.record_ticket_seat(_ticket_id);

  return jsonb_build_object('ok', true, 'profile_id', v_profile,
                            'guest_email', case when v_profile is null then v_email end);
end;
$$;

revoke execute on function public.transfer_ticket_atomic(uuid, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.transfer_ticket_atomic(uuid, uuid, text, uuid) to service_role;

commit;
