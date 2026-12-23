-- The verified subscription webhook records conflicts for financial review.
-- A review is evidence, never an instruction to charge, refund or change access.
create table if not exists public.membership_billing_reviews (
  dedupe_key text primary key,
  space_id uuid not null,
  member_profile_id uuid not null,
  linked_subscription text not null,
  other_subscription text not null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  check (linked_subscription <> other_subscription)
);
alter table public.membership_billing_reviews enable row level security;
revoke all on table public.membership_billing_reviews from public, anon, authenticated;
grant select, insert, update on table public.membership_billing_reviews to service_role;
create index if not exists membership_billing_review_open on public.membership_billing_reviews(created_at) where resolved_at is null;
