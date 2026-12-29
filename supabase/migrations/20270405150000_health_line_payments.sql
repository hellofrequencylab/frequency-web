-- HEALTH-LINE PAYMENTS SEAM (LIVE-4982). Owner 2026-12-29: sell health, holistic and nutraceutical
-- products beside Stripe, with Bitcoin, on every Space's shop ("Every Space's shop too"). Each Space
-- brings its OWN gateway accounts (NMI card, OpenNode Bitcoin): one merchant account may only sell its
-- holder's own products, so Frequency never pools sellers through one account.
--
-- Additive and idempotent:
--   commerce_orders.payment_provider  which gateway took the money (stripe default, nmi, opennode)
--   commerce_orders.provider_txn_id   that gateway's transaction / invoice id (unique per provider)
--   commerce_products.health_line     a product that must never go through Stripe
--   commerce_payment_accounts         one row per Space per provider; keys sealed in the app
--                                     (AES-256-GCM, lib/commerce/providers/seal.ts), service-role only.

alter table public.commerce_orders
  add column if not exists payment_provider text not null default 'stripe',
  add column if not exists provider_txn_id text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'commerce_orders_payment_provider_check') then
    alter table public.commerce_orders
      add constraint commerce_orders_payment_provider_check
      check (payment_provider in ('stripe', 'nmi', 'opennode'));
  end if;
end $$;

create unique index if not exists commerce_orders_provider_txn_uidx
  on public.commerce_orders (payment_provider, provider_txn_id)
  where provider_txn_id is not null;

alter table public.commerce_products
  add column if not exists health_line boolean not null default false;

create table if not exists public.commerce_payment_accounts (
  id            uuid primary key default gen_random_uuid(),
  space_id      uuid not null references public.spaces(id) on delete cascade,
  provider      text not null check (provider in ('nmi', 'opennode')),
  status        text not null default 'pending' check (status in ('pending', 'live', 'failed', 'off')),
  sealed_keys   text not null,
  key_hint      text,
  last_checked_at timestamptz,
  last_error    text,
  created_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (space_id, provider)
);

alter table public.commerce_payment_accounts enable row level security;
revoke all on table public.commerce_payment_accounts from public;
revoke all on table public.commerce_payment_accounts from anon, authenticated;
grant select, insert, update, delete on public.commerce_payment_accounts to service_role;

create index if not exists commerce_payment_accounts_created_by_idx
  on public.commerce_payment_accounts (created_by) where created_by is not null;
