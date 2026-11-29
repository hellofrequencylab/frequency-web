-- SCAN-1368 (owner 2026-11-29, "Yes, save and remind"): the draft a signed-out visitor builds on one of the four quick
-- builders (/free-spotlight, the Create a Space quick builder, /launch-your-website, /email-marketing), saved on the
-- server when they ask for the email link. Until now the draft lived only in the fq_feature_hold cookie, so a link
-- opened in another browser (the phone's mail app, a work laptop) found nothing and the build was lost. It also lets
-- the same 1 hour, 1 day and 3 day reminders Create a Space drafts get (LIVE-1968) reach a visitor who never opened it.
--
-- Two new tables, nothing else changes.
--
--   1. feature_drafts. One open row per (address, feature): a second claim for the same builder replaces the draft,
--      so one person gets one sequence. The draft is the builder's own JSON (lib/feature-builder/draft.ts cleanDraft),
--      capped at 8KB like create_space_drafts.draft, and never a picture. The row remembers the zone the browser
--      reported (no zone, no reminder), when it was last saved, when it was finished (the draft became the real
--      feature), and when the person asked for no more reminders. purge_after is 30 days out and the reminder cron
--      deletes past it, so nothing lives here forever.
--   2. feature_draft_email_log. The claim log for the reminders, one row per (draft, kind), the same shape as
--      create_space_draft_email_log (20270346028700): the runner inserts it first and sends only when the insert went
--      through, so a run that overlaps another cannot send twice. Rows go with their draft (on delete cascade).
--
-- SECURITY POSTURE of both tables: service role only. RLS on with no policy and every default grant revoked from anon
-- and authenticated; both listed in scripts/rls-deny-all.txt. Written and read by lib/feature-builder/draft-io.ts and
-- lib/feature-builder/draft-recovery-io.ts through the admin client, behind the public claim action (which sends the
-- sign-in link through sendSignupLink's per-IP and per-mailbox throttles), the finish route (which needs a session
-- whose own address matches the draft's) and the reminder cron. A draft is opened only by its HMAC-signed link.
--
-- House style: additive and idempotent, no em or en dashes.

begin;

-- ── 1. The drafts ─────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.feature_drafts (
  id              uuid primary key default gen_random_uuid(),
  -- The builder (lib/feature-builder/catalog.ts FeatureId). Checked, so a new builder is a deliberate widening.
  feature         text not null check (feature in ('spotlight', 'space', 'website', 'email')),
  -- Lowercased and trimmed by the writer.
  email           text not null check (char_length(email) between 3 and 254),
  draft           jsonb not null default '{}'::jsonb check (pg_column_size(draft) <= 8192),
  -- The browser's IANA zone, for the 8am to 8pm reminder window. Null means no reminder is ever sent.
  tz              text check (tz is null or char_length(tz) between 1 and 64),
  saved_at        timestamptz not null default now(),
  finished_at     timestamptz,
  unsubscribed_at timestamptz,
  purge_after     timestamptz not null default now() + interval '30 days',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- One open draft per address and builder: the claim action updates it in place.
create unique index if not exists feature_drafts_open_once on public.feature_drafts (lower(email), feature) where finished_at is null;
-- The reminder cron's read: recent saves, newest first.
create index if not exists feature_drafts_saved_idx on public.feature_drafts (saved_at desc);
create index if not exists feature_drafts_purge_idx on public.feature_drafts (purge_after);

drop trigger if exists feature_drafts_set_updated_at on public.feature_drafts;
create trigger feature_drafts_set_updated_at
  before update on public.feature_drafts
  for each row execute function public.set_updated_at();

alter table public.feature_drafts enable row level security;
revoke all on table public.feature_drafts from anon, authenticated;

comment on table public.feature_drafts is
  'SCAN-1368: a signed-out visitor''s quick builder draft (spotlight, space, website, email), saved when they ask for the sign-in link, so the link works in another browser and the 1h/1d/3d reminders can run. One open row per (lower(email), feature). Draft JSON capped at 8KB, never a picture. Service role only (RLS on, no policy). Purged after purge_after by the reminder cron.';

-- ── 2. The reminder claim log ─────────────────────────────────────────────────────────────────────────────────

create table if not exists public.feature_draft_email_log (
  id           uuid primary key default gen_random_uuid(),
  draft_id     uuid not null references public.feature_drafts(id) on delete cascade,
  trigger_kind text not null check (trigger_kind ~ '^[a-z][a-z0-9_]{0,39}$'),
  message_ref  text check (message_ref is null or length(message_ref) <= 200),
  sent_at      timestamptz not null default now(),
  constraint feature_draft_email_log_once unique (draft_id, trigger_kind)
);

alter table public.feature_draft_email_log enable row level security;
revoke all on table public.feature_draft_email_log from anon, authenticated;

comment on table public.feature_draft_email_log is
  'SCAN-1368: service-only claim log for the quick builder draft reminders. One row per (draft, trigger_kind), so a cron that runs twice cannot send twice. A message_ref starting skipped: is a kind that was claimed and not sent.';

commit;
