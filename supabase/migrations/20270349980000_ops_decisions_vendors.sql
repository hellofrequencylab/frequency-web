-- LIVE-3746 (owner 2026-12-14: "build out every element" a COO needs): the decision log and the vendor and
-- access register. Decisions were made in chat and lost, and nobody could say which outside services
-- Frequency depends on or who can get into each one. Both lists grow over time, so each is a table.
--
--   ops_decisions   one decision: a title, the decision in a sentence or two, why, its level (1 the COO
--                   decides alone, 2 the COO and the Janitor decide together, 3 brought to the Women's
--                   Council), its area, where it stands (proposed, decided, reversed), who decided, the
--                   date, an optional amount, an optional review-by date and links. A decision is never
--                   deleted. Reversing one keeps every original field and adds the reversal beside it
--                   (reversed_on, reversed_by, reversal_note), so the log shows what was decided and that
--                   it was undone
--   ops_vendors     one outside service: what it is for, its budget category, its owner, who has access
--                   and at what level, how people sign in, what it costs a month, when it bills and
--                   renews, the plan, the account email or id, its status, notes, its dashboard link and
--                   when it was last reviewed. A vendor is archived, not deleted
--
-- NO SECRET IS STORED HERE. login_method says how people sign in ("SSO", "shared login in the password
-- manager"); account_ref is an email or an account id. A password, token or key never belongs in either
-- table, the form says so, and lib/ops/vendors-core.ts refuses text that looks like one.
--
-- Service role only (lib/ops/decisions.ts and lib/ops/vendors.ts behind the Site Admin page gate): RLS on,
-- no policies, anon and authenticated revoked. Additive and idempotent. House style: no em or en dashes.

begin;

create table if not exists public.ops_decisions (
  id             uuid primary key default gen_random_uuid(),
  title          text not null check (char_length(title) between 1 and 160),
  decision       text not null check (char_length(decision) between 1 and 600),
  why            text check (why is null or char_length(why) <= 1000),
  level          smallint not null check (level in (1, 2, 3)),
  area           text not null check (area in ('community', 'hosts', 'spaces', 'operations', 'money', 'foundation', 'product')),
  status         text not null default 'proposed' check (status in ('proposed', 'decided', 'reversed')),
  decided_by     uuid[] not null default '{}' check (cardinality(decided_by) <= 20),
  decided_on     date,
  amount_cents   bigint check (amount_cents is null or amount_cents between 0 and 10000000000),
  review_on      date,
  links          jsonb not null default '[]'::jsonb check (jsonb_typeof(links) = 'array' and pg_column_size(links) <= 4000),
  reversed_on    date,
  reversed_by    uuid references public.profiles(id) on delete set null,
  reversal_note  text check (reversal_note is null or char_length(reversal_note) <= 600),
  created_by     uuid references public.profiles(id) on delete set null,
  updated_by     uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  -- A decision that was made has a date, and a reversal has its own date and keeps the first one.
  constraint ops_decisions_decided_has_date check (status = 'proposed' or decided_on is not null),
  constraint ops_decisions_reversal_matches check ((status = 'reversed') = (reversed_on is not null))
);

create index if not exists ops_decisions_status_idx on public.ops_decisions (status, decided_on desc);
create index if not exists ops_decisions_review_idx on public.ops_decisions (review_on) where status = 'decided' and review_on is not null;
create index if not exists ops_decisions_reversed_by_idx on public.ops_decisions (reversed_by);
create index if not exists ops_decisions_created_by_idx on public.ops_decisions (created_by);
create index if not exists ops_decisions_updated_by_idx on public.ops_decisions (updated_by);

create table if not exists public.ops_vendors (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null check (char_length(name) between 1 and 80),
  purpose             text check (purpose is null or char_length(purpose) <= 280),
  category            text not null default 'tools' check (category in ('hosting', 'database', 'ads', 'ai', 'email', 'payments', 'tools', 'other')),
  owner_profile_id    uuid references public.profiles(id) on delete set null,
  -- Who has access: a list of { profileId, name, level }. A list inside the row, not a table of its own,
  -- because it is always read and saved whole with its vendor and stays small.
  access              jsonb not null default '[]'::jsonb check (jsonb_typeof(access) = 'array' and pg_column_size(access) <= 8000),
  login_method        text check (login_method is null or char_length(login_method) <= 200),
  monthly_cost_cents  integer check (monthly_cost_cents is null or monthly_cost_cents between 0 and 100000000),
  billing_day         smallint check (billing_day is null or billing_day between 1 and 31),
  renews_on           date,
  plan                text check (plan is null or char_length(plan) <= 80),
  account_ref         text check (account_ref is null or char_length(account_ref) <= 160),
  status              text not null default 'active' check (status in ('active', 'trial', 'cancelling', 'cancelled')),
  notes               text check (notes is null or char_length(notes) <= 2000),
  dashboard_url       text check (dashboard_url is null or char_length(dashboard_url) <= 500),
  last_reviewed_on    date,
  archived_at         timestamptz,
  archived_by         uuid references public.profiles(id) on delete set null,
  created_by          uuid references public.profiles(id) on delete set null,
  updated_by          uuid references public.profiles(id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

-- One live row per service, whatever the capitals: "Start from the usual list" can then never add a
-- vendor that is already in the register. An archived vendor frees its name.
create unique index if not exists ops_vendors_live_name_idx on public.ops_vendors (lower(name)) where archived_at is null;
create index if not exists ops_vendors_owner_idx on public.ops_vendors (owner_profile_id);
create index if not exists ops_vendors_archived_by_idx on public.ops_vendors (archived_by);
create index if not exists ops_vendors_created_by_idx on public.ops_vendors (created_by);
create index if not exists ops_vendors_updated_by_idx on public.ops_vendors (updated_by);

comment on table public.ops_decisions is 'LIVE-3746: the decision log on /admin/decisions. Never deleted; a reversal is recorded beside the original. Service role only.';
comment on table public.ops_vendors is 'LIVE-3746: the vendor and access register on /admin/vendors. Holds no password, token or key. Service role only.';

alter table public.ops_decisions enable row level security;
alter table public.ops_vendors enable row level security;
revoke all on table public.ops_decisions from public, anon, authenticated;
revoke all on table public.ops_vendors from public, anon, authenticated;
grant all on public.ops_decisions to service_role;
grant all on public.ops_vendors to service_role;

commit;
