-- A MEMBER BENEFIT'S LIMIT COUNTS. "1 use a month" was never counted: nothing wrote
-- space_benefit_redemptions, so every capped benefit was unlimited.
--
-- THE RULE. One purchase (or one free claim) is one use, whatever the ticket quantity.
--   held      the member opened a checkout or is claiming a free place. It counts against the limit until
--             held_until, so two checkouts opened at once cannot both have the last use.
--   used      held_until is null. The ticket settled, or the free claim landed on the guest list.
--   released  released_at is set. The checkout was abandoned, the ticket was refunded, the member gave up
--             the free place before being checked in, or the event was cancelled. It no longer counts.
--
-- WHY TRIGGERS. A ticket and its use then change in ONE transaction, on every path that settles or refunds
-- a ticket. settle_ticket_atomic flips a pending ticket once, so a repeated or doubled payment event moves
-- nothing here either. A payment is always honoured: a hold that ran out before the money arrived still
-- becomes a use.
--
-- source_key names the purchase: 'ticket:<checkout session id>' or 'claim:<event id>:<profile id>'.
--
-- Additive and safe to re-run. Service role only, like the table it extends. Apply BEFORE the app code that
-- reads the new columns: without them a capped benefit does not apply (it is never given away uncounted).
--
-- ROLLBACK: drop trigger trg_z_ticket_benefit_use on event_tickets, trg_z_rsvp_benefit_use on event_rsvps and
--   trg_z_event_benefit_use on events; drop functions ticket_benefit_use(), rsvp_benefit_use(),
--   event_cancel_benefit_use(), hold_benefit_use(uuid, uuid, text, text, integer, integer) and
--   release_benefit_use(text); drop index space_benefit_redemptions_source_idx; delete rows that are held or
--   released; drop columns source_key, held_until, released_at.
begin;

alter table public.space_benefit_redemptions
  add column if not exists source_key  text,
  add column if not exists held_until  timestamptz,
  add column if not exists released_at timestamptz;

comment on column public.space_benefit_redemptions.source_key is
  'The purchase this use belongs to: ticket:<checkout session id> or claim:<event id>:<profile id>. One purchase is one use.';
comment on column public.space_benefit_redemptions.held_until is
  'Set while a checkout or claim is open: it counts against the limit until then. Null once the use is final.';
comment on column public.space_benefit_redemptions.released_at is
  'When the use was given back (abandoned checkout, refund, given-up free place, cancelled event). Null while it counts.';

create unique index if not exists space_benefit_redemptions_source_idx
  on public.space_benefit_redemptions (source_key) where source_key is not null;

-- Take one use if the limit allows it. Serialized per member and benefit. Returns { reserved } and, when it
-- is refused, a reason: 'used' (the limit is spent), 'held' (open checkouts hold the rest, listed oldest
-- first in blocking) or 'gone' (the benefit no longer exists). Asking again for the same purchase is safe.
create or replace function public.hold_benefit_use(
  _benefit_id uuid, _member uuid, _period_key text, _source_key text, _amount_cents integer, _hold_minutes integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_max      integer;
  v_used     integer;
  v_blocking text[];
begin
  if coalesce(_source_key, '') = '' or coalesce(_hold_minutes, 0) <= 0 then
    raise exception 'A benefit use needs a purchase and a hold time.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('benefit_use:' || _benefit_id::text || ':' || _member::text, 0));

  select max_uses into v_max from public.space_member_benefits where id = _benefit_id;
  if not found then
    return jsonb_build_object('reserved', false, 'reason', 'gone');
  end if;

  -- This purchase's own row never counts against itself.
  select count(*) filter (where r.held_until is null),
         array_agg(r.source_key order by r.created_at) filter (where r.held_until > now())
    into v_used, v_blocking
    from public.space_benefit_redemptions r
   where r.benefit_id = _benefit_id and r.member_profile_id = _member and r.period_key = _period_key
     and r.released_at is null and r.source_key is distinct from _source_key;

  if v_max is not null and v_used >= v_max then
    return jsonb_build_object('reserved', false, 'reason', 'used');
  end if;
  if v_max is not null and v_used + coalesce(cardinality(v_blocking), 0) >= v_max then
    return jsonb_build_object('reserved', false, 'reason', 'held', 'blocking', to_jsonb(v_blocking));
  end if;

  insert into public.space_benefit_redemptions as r
    (benefit_id, member_profile_id, period_key, source_key, amount_cents, held_until)
  values (_benefit_id, _member, _period_key, _source_key, greatest(0, coalesce(_amount_cents, 0)),
          now() + make_interval(mins => _hold_minutes))
  on conflict (source_key) where source_key is not null do update
     set benefit_id = excluded.benefit_id, member_profile_id = excluded.member_profile_id,
         period_key = excluded.period_key, amount_cents = excluded.amount_cents,
         held_until = excluded.held_until, released_at = null
   -- A use that is already final stays final: asking again must not turn it back into a hold.
   where r.held_until is not null or r.released_at is not null;
  return jsonb_build_object('reserved', true);
end $$;
revoke execute on function public.hold_benefit_use(uuid, uuid, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.hold_benefit_use(uuid, uuid, text, text, integer, integer) to service_role;

-- Give back a HOLD whose checkout never opened or can no longer be paid. It never touches a final use.
create or replace function public.release_benefit_use(_source_key text)
returns boolean
language sql
security definer
set search_path = public, pg_temp
as $$
  with freed as (
    update public.space_benefit_redemptions set released_at = now()
     where source_key = _source_key and released_at is null and held_until is not null
    returning 1
  )
  select exists (select 1 from freed);
$$;
revoke execute on function public.release_benefit_use(text) from public, anon, authenticated;
grant execute on function public.release_benefit_use(text) to service_role;

-- The ticket decides the use.
create or replace function public.ticket_benefit_use()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status = 'succeeded' and old.status is distinct from 'succeeded' then
    update public.space_benefit_redemptions set held_until = null, released_at = null
     where source_key = 'ticket:' || new.stripe_checkout_session_id;
  elsif new.status in ('failed', 'refunded') and old.status is distinct from new.status then
    update public.space_benefit_redemptions set released_at = now()
     where source_key = 'ticket:' || new.stripe_checkout_session_id and released_at is null;
  elsif new.status = 'pending' and new.payment_processing_at is not null and old.payment_processing_at is null then
    -- A bank payment that takes days to settle keeps its use, one day longer than it keeps its seat.
    update public.space_benefit_redemptions set held_until = new.payment_processing_at + interval '8 days'
     where source_key = 'ticket:' || new.stripe_checkout_session_id and held_until is not null and released_at is null;
  end if;
  return null;
end $$;
revoke execute on function public.ticket_benefit_use() from public, anon, authenticated;

drop trigger if exists trg_z_ticket_benefit_use on public.event_tickets;
create trigger trg_z_ticket_benefit_use after update of status, payment_processing_at on public.event_tickets
  for each row when (new.stripe_checkout_session_id is not null)
  execute function public.ticket_benefit_use();

-- A free claim is a place on the guest list, so that row decides the use. A member who was checked in keeps
-- the use spent, whatever happens to the row afterwards.
create or replace function public.rsvp_benefit_use()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op <> 'DELETE' and new.status in ('going', 'waitlist') then
    if tg_op = 'INSERT' or old.status not in ('going', 'waitlist') then
      update public.space_benefit_redemptions set held_until = null, released_at = null
       where source_key = 'claim:' || new.event_id::text || ':' || new.profile_id::text;
    end if;
  elsif tg_op <> 'INSERT' and old.status in ('going', 'waitlist') and old.attended_at is null then
    update public.space_benefit_redemptions set released_at = now()
     where source_key = 'claim:' || old.event_id::text || ':' || old.profile_id::text and released_at is null;
  end if;
  return null;
end $$;
revoke execute on function public.rsvp_benefit_use() from public, anon, authenticated;

drop trigger if exists trg_z_rsvp_benefit_use on public.event_rsvps;
create trigger trg_z_rsvp_benefit_use after insert or delete or update of status on public.event_rsvps
  for each row execute function public.rsvp_benefit_use();

-- A cancelled event gives its free claims back. Paid tickets come back through their refund.
create or replace function public.event_cancel_benefit_use()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.space_benefit_redemptions r set released_at = now()
    from public.event_rsvps e
   where e.event_id = new.id and e.profile_id is not null and e.attended_at is null
     and r.source_key = 'claim:' || e.event_id::text || ':' || e.profile_id::text and r.released_at is null;
  return null;
end $$;
revoke execute on function public.event_cancel_benefit_use() from public, anon, authenticated;

drop trigger if exists trg_z_event_benefit_use on public.events;
create trigger trg_z_event_benefit_use after update of is_cancelled on public.events
  for each row when (new.is_cancelled and not old.is_cancelled)
  execute function public.event_cancel_benefit_use();

commit;
