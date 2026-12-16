-- EXCLUSIVE THEME LICENSES (LIVE-4200, owner 2026-12-16: "if nobody is using the theme yet ... someone can purchase it
-- as an exclusive theme for themselves. This is a buy once and it's taken out of the library").
--
-- A Space owner may buy a public website theme that no Space wears, once, paid to Frequency. From the sale on, the
-- theme leaves every public surface (/themes, pickers, sitemap, llms.txt) and only the buying Space may wear it.
-- This table is the record of that, one row per attempt:
--
--   held      a checkout is open; the row reserves the theme until held_until (30 minutes) so two people cannot pay
--             for it at once. A hold past held_until is dead: lib/theme/exclusives.ts marks it expired before a new
--             hold is taken.
--   sold      paid. The theme is the Space's. If the Space is ever deleted the row keeps status sold with space_id
--             null, so the theme stays retired and is never sold again.
--   refunded  paid back inside the refund window; the theme returns to the library.
--   expired   a hold that lapsed with no payment.
--
-- At most one live (held or sold) row per theme: the partial unique index below is the guard, not application code.
--
-- Writes are service role only (the checkout action and the Stripe webhook). Pages read which themes are sold
-- through public.sold_site_themes(), SECURITY DEFINER, which returns only theme id and Space id: which Space wears a
-- theme is already public on its website. No buyer, amount or Stripe id leaves.
--
-- Additive and idempotent. Rollback: drop function public.sold_site_themes(); drop table public.theme_exclusives.
-- House style: no em or en dashes.

begin;

create table if not exists public.theme_exclusives (
  id                          uuid primary key default gen_random_uuid(),
  theme_id                    text not null check (theme_id ~ '^[a-z0-9-]{1,48}$'),
  space_id                    uuid references public.spaces(id) on delete set null,
  buyer_profile_id            uuid references public.profiles(id) on delete set null,
  status                      text not null default 'held' check (status in ('held', 'sold', 'refunded', 'expired')),
  amount_cents                integer not null check (amount_cents between 0 and 10000000),
  currency                    text not null default 'usd' check (currency ~ '^[a-z]{3}$'),
  stripe_checkout_session_id  text unique check (stripe_checkout_session_id is null or char_length(stripe_checkout_session_id) <= 255),
  stripe_payment_intent_id    text unique check (stripe_payment_intent_id is null or char_length(stripe_payment_intent_id) <= 255),
  held_until                  timestamptz,
  sold_at                     timestamptz,
  refunded_at                 timestamptz,
  refund_note                 text check (refund_note is null or char_length(refund_note) <= 600),
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now(),
  -- Each state carries its own date, so a row can never claim a sale or a refund it has no time for.
  constraint theme_exclusives_held_has_deadline check (status <> 'held' or held_until is not null),
  constraint theme_exclusives_sold_has_date check (status not in ('sold', 'refunded') or sold_at is not null),
  constraint theme_exclusives_refund_has_date check ((status = 'refunded') = (refunded_at is not null))
);

-- The guard: one hold or one sale per theme, ever at a time.
create unique index if not exists theme_exclusives_one_live_idx on public.theme_exclusives (theme_id) where status in ('held', 'sold');
create index if not exists theme_exclusives_space_idx on public.theme_exclusives (space_id);
create index if not exists theme_exclusives_buyer_idx on public.theme_exclusives (buyer_profile_id);

comment on table public.theme_exclusives is 'LIVE-4200: exclusive website theme licences (held, sold, refunded, expired). One live row per theme. Service role writes; public.sold_site_themes() is the only public read.';

alter table public.theme_exclusives enable row level security;
revoke all on table public.theme_exclusives from public, anon, authenticated;
grant all on public.theme_exclusives to service_role;

create or replace function public.sold_site_themes()
returns table (theme_id text, space_id uuid)
language sql stable security definer
set search_path = public
as $$
  select e.theme_id, e.space_id from public.theme_exclusives e where e.status = 'sold';
$$;

revoke all on function public.sold_site_themes() from public, anon, authenticated;
grant execute on function public.sold_site_themes() to anon, authenticated, service_role;

commit;
