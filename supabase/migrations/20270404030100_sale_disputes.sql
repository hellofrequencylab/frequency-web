-- CHARGEBACKS ON GIFTS AND TICKETS (Giving, Marketplace). PROPOSED, tested on a disposable database only
-- (test/local-db/sale_disputes.py).
--
-- WHY. When a bank opens a chargeback it takes the money back at once. A disputed ticket still opened the
-- door and a disputed gift still counted as raised, and losing the dispute changed nothing.
--
-- WHAT THIS ADDS.
--   * sale_disputes: one row per chargeback, keyed by its id, with how it stands: open, won or lost. A
--     decided chargeback never goes back to open, so a late or repeated event changes nothing.
--   * disputed_at on event_tickets and space_donations: set while the money is with the bank. The row stays
--     'succeeded', so a ticket on hold keeps its seat and nobody else can buy it. Totals leave it out and
--     the door refuses it. Winning clears it. Losing leaves it set until the app's existing refund record
--     (refund_ticket_atomic, or the gift's) flips the row to 'refunded' and gives the seat back.
--   * record_sale_dispute(): writes both in one transaction, under the sale's row lock.
--   * door_admit_seat() refuses a ticket on hold. The rest of that function is unchanged.
--
-- A chargeback for less than the whole payment is recorded and changes nothing else, the rule a partial
-- refund already follows on both tables. No money moves here.
--
-- Additive and idempotent. ROLLBACK:
--   re-run door_admit_seat from 20270402030000_door_admits_one_person_once.sql, then
--   drop function if exists public.record_sale_dispute(text, text, text, integer);
--   drop table if exists public.sale_disputes;
--   drop index if exists public.event_tickets_payment_intent_idx;
--   alter table public.event_tickets drop column if exists disputed_at;
--   alter table public.space_donations drop column if exists disputed_at;

begin;
set local lock_timeout = '3s';

alter table public.event_tickets   add column if not exists disputed_at timestamptz;
alter table public.space_donations add column if not exists disputed_at timestamptz;
comment on column public.event_tickets.disputed_at is
  'Set while a chargeback holds this payment: the ticket keeps its seat but does not open the door or count as earned. Written only by record_sale_dispute().';
comment on column public.space_donations.disputed_at is
  'Set while a chargeback holds this gift: it does not count as raised. Written only by record_sale_dispute().';
create index if not exists event_tickets_payment_intent_idx
  on public.event_tickets (stripe_payment_intent_id) where stripe_payment_intent_id is not null;

create table if not exists public.sale_disputes (
  dispute_id               text primary key,
  stripe_payment_intent_id text not null,
  outcome                  text not null check (outcome in ('open', 'won', 'lost')),
  amount_cents             integer not null check (amount_cents >= 0),
  opened_at                timestamptz not null default now(),
  decided_at               timestamptz
);
create index if not exists sale_disputes_payment_intent_idx on public.sale_disputes (stripe_payment_intent_id);
alter table public.sale_disputes enable row level security;
revoke all on table public.sale_disputes from public, anon, authenticated, service_role;
grant select on public.sale_disputes to service_role;
comment on table public.sale_disputes is
  'One row per chargeback on a ticket or a gift, and how it stands. amount_cents is what the buyer has back if it is lost. Written only by record_sale_dispute().';

-- Returns how the sale stands now: 'none' (no ticket or gift was paid for by this payment), 'open',
-- 'lost', 'partial' (this chargeback is for less than the payment) or 'clear'.
create or replace function public.record_sale_dispute(
  _dispute_id text, _payment_intent_id text, _outcome text, _amount_cents integer
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total bigint;
  v_sales integer;
  v_state text;
  v_this  public.sale_disputes%rowtype;
begin
  if coalesce(_dispute_id, '') = '' or coalesce(_payment_intent_id, '') = ''
     or _outcome is null or _outcome not in ('open', 'won', 'lost') then
    raise exception 'record_sale_dispute: bad arguments';
  end if;

  -- The sale is the lock: two events for one payment take turns.
  perform 1 from public.event_tickets t
    where t.stripe_payment_intent_id = _payment_intent_id order by t.id for update;
  perform 1 from public.space_donations d
    where d.stripe_payment_intent_id = _payment_intent_id order by d.id for update;
  select count(*), coalesce(sum(s.amount_cents), 0) into v_sales, v_total from (
    select t.amount_cents from public.event_tickets t
      where t.stripe_payment_intent_id = _payment_intent_id and t.status in ('succeeded', 'refunded')
    union all
    select d.amount_cents from public.space_donations d
      where d.stripe_payment_intent_id = _payment_intent_id and d.status in ('succeeded', 'refunded')
  ) s;
  if v_sales = 0 then return 'none'; end if;

  insert into public.sale_disputes as x (dispute_id, stripe_payment_intent_id, outcome, amount_cents, decided_at)
  values (_dispute_id, _payment_intent_id, _outcome, greatest(coalesce(_amount_cents, 0), 0),
          case when _outcome <> 'open' then now() end)
  on conflict (dispute_id) do update
     set outcome      = case when x.outcome = 'open' then excluded.outcome else x.outcome end,
         decided_at   = coalesce(x.decided_at, excluded.decided_at),
         amount_cents = greatest(x.amount_cents, excluded.amount_cents)
   where x.stripe_payment_intent_id = excluded.stripe_payment_intent_id
  returning x.* into v_this;
  if v_this.dispute_id is null then
    raise exception 'record_sale_dispute: that dispute belongs to another payment';
  end if;

  select case when bool_or(x.outcome = 'lost') then 'lost' when bool_or(x.outcome = 'open') then 'open' end
    into v_state
    from public.sale_disputes x
   where x.stripe_payment_intent_id = _payment_intent_id and x.amount_cents >= v_total;

  update public.event_tickets t
     set disputed_at = case when v_state is null then null else now() end
   where t.stripe_payment_intent_id = _payment_intent_id and t.status = 'succeeded'
     and (t.disputed_at is null) = (v_state is not null);
  update public.space_donations d
     set disputed_at = case when v_state is null then null else now() end
   where d.stripe_payment_intent_id = _payment_intent_id and d.status = 'succeeded'
     and (d.disputed_at is null) = (v_state is not null);

  if v_state is null and v_this.outcome <> 'won' then return 'partial'; end if;
  return coalesce(v_state, 'clear');
end;
$$;
revoke all on function public.record_sale_dispute(text, text, text, integer) from public, anon, authenticated;
grant execute on function public.record_sale_dispute(text, text, text, integer) to service_role;
comment on function public.record_sale_dispute(text, text, text, integer) is
  'Record one chargeback on a ticket or gift and hold or release the sale to match. Idempotent, any order. Moves no money. service_role only.';

-- ── The door refuses a ticket on hold ───────────────────────────────────────────────────────────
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
    if t.status <> 'succeeded' or t.refunded_at is not null or t.disputed_at is not null then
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

commit;
