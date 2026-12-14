-- LIVE-3744 (owner 2026-12-14: "build out every element" a COO needs): budget and spend. The COO role owns
-- the budget ("vendors and tools within budget; spending up to an agreed limit"), and nobody could see what
-- Frequency spends in a month. /admin/budget reads AI and Ads live; everything else has no billing read
-- wired, so a person enters it. These two tables hold what is entered by hand.
--
--   ops_budget_months    the month's amount for one category, entered from its invoice: one row per month
--                        and category, with who entered it and when. Typing 0 is a row (nothing was spent);
--                        no row means not entered yet, which the page never shows as $0
--   ops_budget_entries   a dated one-off spend: date, category, vendor, amount, note. Added to its
--                        category's month. Its own table because a month can hold many and each is
--                        changed or deleted on its own
--
-- The limits per category and the agreed spending limit are one platform_settings row (ops_budget), not
-- here: they are a single small document.
--
-- Service role only (lib/ops/budget.ts behind the staff page gate): RLS on, no policies, anon and
-- authenticated revoked. Additive and idempotent. House style: no em or en dashes.

begin;

create table if not exists public.ops_budget_months (
  month         text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  category      text not null check (category in ('hosting', 'database', 'ads', 'ai', 'email', 'payments', 'tools', 'other')),
  amount_cents  integer not null check (amount_cents between 0 and 100000000),
  note          text check (note is null or char_length(note) <= 280),
  entered_by    uuid references public.profiles(id) on delete set null,
  entered_at    timestamptz not null default now(),
  primary key (month, category)
);

create index if not exists ops_budget_months_entered_by_idx on public.ops_budget_months (entered_by);

create table if not exists public.ops_budget_entries (
  id            uuid primary key default gen_random_uuid(),
  spent_on      date not null,
  category      text not null check (category in ('hosting', 'database', 'ads', 'ai', 'email', 'payments', 'tools', 'other')),
  vendor        text not null check (char_length(vendor) between 1 and 80),
  amount_cents  integer not null check (amount_cents between 1 and 100000000),
  note          text check (note is null or char_length(note) <= 280),
  created_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_by    uuid references public.profiles(id) on delete set null,
  updated_at    timestamptz
);

create index if not exists ops_budget_entries_spent_on_idx on public.ops_budget_entries (spent_on desc);
create index if not exists ops_budget_entries_created_by_idx on public.ops_budget_entries (created_by);
create index if not exists ops_budget_entries_updated_by_idx on public.ops_budget_entries (updated_by);

comment on table public.ops_budget_months is 'LIVE-3744: one category''s spend for one month, entered by hand on /admin/budget. Service role only.';
comment on table public.ops_budget_entries is 'LIVE-3744: a dated one-off spend entry on /admin/budget. Service role only.';

alter table public.ops_budget_months enable row level security;
alter table public.ops_budget_entries enable row level security;
revoke all on table public.ops_budget_months from public, anon, authenticated;
revoke all on table public.ops_budget_entries from public, anon, authenticated;
grant all on public.ops_budget_months to service_role;
grant all on public.ops_budget_entries to service_role;

commit;
