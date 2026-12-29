-- PAYPAL AND VENMO (LIVE-4990). Layer 2 of the payment strategy the owner picked on 2026-12-29 ("Yes,
-- all three layers"): a Space connects its own PayPal business account to Frequency (PayPal's
-- multiparty seller onboarding) and buyers pay with PayPal or Venmo. The money goes straight to the
-- Space's PayPal account; Frequency takes no fee on it.
--
-- Widens the two gateway lists the health-line seam (20270406100000) created, nothing else:
--   commerce_orders.payment_provider    + 'paypal'  (provider_txn_id holds the PayPal order id)
--   commerce_payment_accounts.provider  + 'paypal'  (sealed_keys holds the seller's PayPal merchant id)
-- Idempotent: each constraint is dropped if present and re-added with the wider list. Every existing
-- row already satisfies the wider list, so the re-add validates without rewriting anything.

alter table public.commerce_orders
  drop constraint if exists commerce_orders_payment_provider_check;
alter table public.commerce_orders
  add constraint commerce_orders_payment_provider_check
  check (payment_provider in ('stripe', 'nmi', 'opennode', 'paypal'));

alter table public.commerce_payment_accounts
  drop constraint if exists commerce_payment_accounts_provider_check;
alter table public.commerce_payment_accounts
  add constraint commerce_payment_accounts_provider_check
  check (provider in ('nmi', 'opennode', 'paypal'));
