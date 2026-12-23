-- A LOST CHARGEBACK COMES OUT OF THE SELLER'S SHARE (LIVE-4671, LIVE-4674, ADR-2038). PROPOSED, tested on a disposable
-- database only (test/local-db/order_dispute_reversals.py).
--
-- WHY. A single-seller order, a ticket and a gift are each one destination charge. When the buyer's bank decides for the buyer, the
-- money leaves Frequency's balance and the seller kept their transfer. The seller now gives back what they
-- were paid for the disputed amount. A split order already does this on commerce_order_transfers.
--
-- WHAT THIS ADDS. commerce_dispute_reversals: one row per lost chargeback, written before any money moves,
-- so a reversal that fails is still owed and the half-hourly reconciler finds it.
--   next_attempt_at  when it may next be tried. A worker claims the row by moving this forward, so two
--                    workers never call Stripe together, and a failed try waits its turn.
--   attempts         only ever rises; the claim is a compare-and-set on it.
--   refusals         how often Stripe said no. It joins the idempotency key, because Stripe replays a
--                    stored refusal for a day.
--   staff_told_at    when staff were told it is not landing. Once.
--
-- Additive and idempotent. No money moves here. ROLLBACK:
--   drop table if exists public.commerce_dispute_reversals;

begin;
set local lock_timeout = '3s';

create table if not exists public.commerce_dispute_reversals (
  dispute_id         text primary key check (dispute_id <> ''),
  -- The order it is about, or null for a ticket or a gift, which stripe_payment_intent_id finds. A money
  -- record outlives nothing it belongs to: an order with one cannot be deleted.
  order_id           uuid references public.commerce_orders(id) on delete restrict,
  stripe_charge_id   text not null check (stripe_charge_id <> ''),
  stripe_payment_intent_id text not null check (stripe_payment_intent_id <> ''),
  disputed_cents     integer not null check (disputed_cents > 0),
  currency           text not null default 'usd',
  status             text not null default 'owed' check (status in ('owed', 'reversed')),
  reversed_cents     integer not null default 0 check (reversed_cents >= 0),
  stripe_reversal_id text,
  attempts           integer not null default 0 check (attempts >= 0),
  refusals           integer not null default 0 check (refusals >= 0),
  next_attempt_at    timestamptz not null default now(),
  staff_told_at      timestamptz,
  last_error         text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists commerce_dispute_reversals_order_idx on public.commerce_dispute_reversals (order_id);
create index if not exists commerce_dispute_reversals_due_idx
  on public.commerce_dispute_reversals (next_attempt_at) where status = 'owed';

alter table public.commerce_dispute_reversals enable row level security;
revoke all on table public.commerce_dispute_reversals from public, anon, authenticated, service_role;
grant select, insert, update on public.commerce_dispute_reversals to service_role;
comment on table public.commerce_dispute_reversals is
  'One row per lost chargeback on a single-seller order, a ticket or a gift (LIVE-4671, LIVE-4674, ADR-2038): what the seller gives back from their transfer. Written when the dispute closes lost, retried by /api/cron/reconcile-transfers until it lands. Service role only.';
comment on column public.commerce_dispute_reversals.reversed_cents is
  'Cents taken back from the seller''s transfer for this chargeback. Frequency''s fee on them is returned to the seller by the same call. 0 on a reversed row means earlier refunds had already taken the whole transfer back.';

commit;
