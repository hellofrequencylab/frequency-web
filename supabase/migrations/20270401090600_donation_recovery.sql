-- Local proposal. No historical donor is retried. Null means the gift predates
-- receipt tracking or has not settled. No addresses or provider errors saved.
alter table public.space_donations
  add column if not exists receipt_state text
    check (receipt_state in ('pending', 'failed', 'queued')),
  add column if not exists refund_ledger_pending boolean not null default false;

comment on column public.space_donations.receipt_state is
  'Transactional donor and Space notices only. Queued means accepted by the outbox, not delivered.';
comment on column public.space_donations.refund_ledger_pending is
  'Full refund recorded but financial reversal still needs confirmation.';
