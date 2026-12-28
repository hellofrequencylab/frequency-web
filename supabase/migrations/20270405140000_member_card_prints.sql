-- PRINTED MEMBER CARDS (LIVE-4885). See docs/BUILD-BACKLOG.json for status and docs/LOYALTY.md
-- "Member cards" for the program; this file explains the schema, it does not track the work.
--
-- member_card_prints: one row per physical card ordered from the print vendor (InstantCard), for a
-- member's own card (first issue or replacement) or for cards a Space orders for its people (a
-- Business's co-branded regulars cards, a Collective's member cards). Who may order what and the
-- price are the pure rules in lib/member-cards/print-eligibility.ts (owner rulings 2026-12-03).
--   • status: requested (asked, nothing sent) -> submitted (sent to the vendor) -> shipped, or
--     cancelled / failed. Ordering stays manual until the owner turns the order switch on.
--   • price_cents is what the order costs the buyer (0 when included). No money moves here.
--   • ship_to holds the mailing address the member typed, for the vendor's mailing only.
--   • One live first card per member per design (the partial unique index), so a double click or a
--     retry never prints two "first" cards.
--
-- Service role only (lib/member-cards is the tenancy wall).
--
-- Additive and idempotent. ROLLBACK: drop table if exists public.member_card_prints;

begin;

create table if not exists public.member_card_prints (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles(id) on delete set null,
  space_id uuid references public.spaces(id) on delete set null,
  ordered_by uuid references public.profiles(id) on delete set null,
  member_card_id uuid references public.member_cards(id) on delete set null,
  design text not null check (design in ('crew', 'business', 'founder')),
  reason text not null check (reason in ('first', 'replacement', 'regulars', 'collective_member')),
  status text not null default 'requested' check (status in ('requested', 'submitted', 'shipped', 'cancelled', 'failed')),
  price_cents integer not null default 0 check (price_cents >= 0),
  ship_to jsonb,
  vendor_card_id text,
  vendor_print_job_id text,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint member_card_prints_has_owner check (profile_id is not null or space_id is not null)
);
create index if not exists member_card_prints_profile_idx on public.member_card_prints(profile_id) where profile_id is not null;
create index if not exists member_card_prints_space_idx on public.member_card_prints(space_id) where space_id is not null;
create index if not exists member_card_prints_member_card_id_idx on public.member_card_prints(member_card_id) where member_card_id is not null;
create index if not exists member_card_prints_ordered_by_idx on public.member_card_prints(ordered_by) where ordered_by is not null;
create index if not exists member_card_prints_status_idx on public.member_card_prints(status, created_at);
create unique index if not exists member_card_prints_one_first_idx
  on public.member_card_prints(profile_id, design)
  where reason = 'first' and status not in ('cancelled', 'failed');
alter table public.member_card_prints enable row level security;
revoke all on table public.member_card_prints from public, anon, authenticated;
grant all on public.member_card_prints to service_role;
comment on table public.member_card_prints is 'LIVE-4885 printed member cards: one row per physical card ordered from the print vendor. Service role only; lib/member-cards gates every read and write.';

commit;
