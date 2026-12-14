-- LIVE-3745 (owner 2026-12-14: "build out every element" a COO needs): grants and sponsorships. Year-one
-- goal 4 is a first grant or sponsorship of $25,000 or more, and there was no place to track one.
--
-- A grant or a sponsorship is a Deal: one crm_deals row on Frequency's own pipeline, told apart by its lane
-- (crm_deals.source = 'grant' or 'sponsorship'). The Deal already holds the name, the amount asked for, the
-- deadline and whether it is open, won or lost. crm_deals has no column and no json field for the rest, so
-- this one table holds it, one row per Deal:
--
--   stage              the stage inside the lane (Researching, Preparing, Submitted, Awarded, Reporting,
--                      Declined for a grant; Lead, Pitched, Negotiating, Committed, Paid, Declined for a
--                      sponsorship). The Pipeline board's columns belong to the whole Space, so a lane
--                      cannot have its own columns there. The list of stages lives in lib/ops/grants-core.ts
--   funder             who the money comes from
--   awarded_cents      what was awarded or committed, when it differs from what was asked for
--   decision_expected  the day an answer is expected
--   reports            report due dates, each with a done flag: [{"due":"2027-06-30","done":false}]
--   restricted         true restricted, false unrestricted, null not said yet
--   entity             which entity applies: the Foundation through its fiscal sponsor, or Labs
--   links              links to the application documents: [{"label":"Budget","url":"https://..."}]
--   note               free text
--
-- A side table and not new columns on crm_deals, so every other Space's Deals carry nothing they never use
-- and a Deal that is deleted takes its details with it.
--
-- Service role only (lib/ops/grants.ts behind the Site Admin page gate): RLS on, no policies, anon and
-- authenticated revoked. Additive and idempotent. House style: no em or en dashes.

begin;

create table if not exists public.ops_grant_details (
  deal_id            uuid primary key references public.crm_deals(id) on delete cascade,
  stage              text check (stage is null or char_length(stage) <= 40),
  funder             text check (funder is null or char_length(funder) <= 160),
  awarded_cents      bigint check (awarded_cents is null or awarded_cents >= 0),
  decision_expected  date,
  reports            jsonb not null default '[]'::jsonb check (jsonb_typeof(reports) = 'array' and pg_column_size(reports) <= 4000),
  restricted         boolean,
  entity             text check (entity is null or entity in ('foundation', 'labs')),
  links              jsonb not null default '[]'::jsonb check (jsonb_typeof(links) = 'array' and pg_column_size(links) <= 8000),
  note               text check (note is null or char_length(note) <= 1000),
  updated_by         uuid references public.profiles(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index if not exists ops_grant_details_updated_by_idx on public.ops_grant_details (updated_by);

comment on table public.ops_grant_details is 'LIVE-3745: what a grant or sponsorship Deal (crm_deals, source grant or sponsorship) has no column for. One row per Deal. Service role only.';

alter table public.ops_grant_details enable row level security;
revoke all on table public.ops_grant_details from public, anon, authenticated;
grant all on public.ops_grant_details to service_role;

commit;
