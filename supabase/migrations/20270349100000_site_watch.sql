-- OPS-SW-1 (owner 2026-12-09, "I want this website to be self analyzing and repairing"): Site Watch.
-- A daily job reads GA4, Search Console, real-visitor page speed, email delivery, payments, crons, the queue
-- and a live self-check, flags what drifted from its own recent baseline, applies the safe fixes (sitemap
-- resubmit, IndexNow ping) and keeps one row per problem here so Vera, the admin page and the digest read
-- the same list.
--
-- site_watch_runs: one row per run (the signals it read, counts, fixes it made).
-- site_watch_findings: one row per distinct problem (fingerprint). A run that sees it again bumps
-- last_seen_at and seen_count; a run that no longer sees it marks it resolved. muted findings stay muted.
--
-- Service role only: no policies, and anon / authenticated hold no grant. Additive and idempotent.

create table if not exists public.site_watch_runs (
  id uuid primary key default gen_random_uuid(),
  ran_at timestamptz not null default now(),
  signals jsonb not null default '{}'::jsonb,
  sources jsonb not null default '{}'::jsonb,
  finding_count integer not null default 0 check (finding_count >= 0),
  new_count integer not null default 0 check (new_count >= 0),
  fixes jsonb not null default '[]'::jsonb,
  duration_ms integer
);

create index if not exists site_watch_runs_ran_at_idx on public.site_watch_runs (ran_at desc);

create table if not exists public.site_watch_findings (
  id uuid primary key default gen_random_uuid(),
  fingerprint text not null unique check (char_length(fingerprint) between 1 and 200),
  kind text not null check (char_length(kind) between 1 and 80),
  severity text not null check (severity in ('info', 'warn', 'critical')),
  title text not null check (char_length(title) between 1 and 300),
  detail text,
  evidence jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open', 'fixed', 'resolved', 'muted')),
  fix jsonb,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  seen_count integer not null default 1 check (seen_count >= 1),
  resolved_at timestamptz,
  notified_at timestamptz
);

create index if not exists site_watch_findings_open_idx
  on public.site_watch_findings (severity, last_seen_at desc)
  where status in ('open', 'fixed');

comment on table public.site_watch_runs is
  'OPS-SW-1: one row per Site Watch run (signals read, sources ok/unavailable, fixes applied). Service role only.';
comment on table public.site_watch_findings is
  'OPS-SW-1: one row per distinct Site Watch problem by fingerprint. open -> resolved when a run stops seeing it; fixed = a safe auto-fix ran; muted = staff silenced it. Service role only.';

alter table public.site_watch_runs enable row level security;
alter table public.site_watch_findings enable row level security;
revoke all on table public.site_watch_runs from public, anon, authenticated;
revoke all on table public.site_watch_findings from public, anon, authenticated;
grant all on public.site_watch_runs to service_role;
grant all on public.site_watch_findings to service_role;
