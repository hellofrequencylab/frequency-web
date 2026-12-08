-- EMAIL-107 / EMAIL-108 (owner 2026-12-08): founder cold outreach moves off Resend onto Google Workspace
-- inboxes on a separate domain (findafreq.com), sent through the Gmail API by a service account with
-- domain-wide delegation. One row per inbox. The drip runner reserves a send on an inbox by counting it in
-- sent_on / sent_today (Pacific day); the reply-sync cron reads each inbox's new mail from last_history_id.
--
-- Service role only: no policies, and anon / authenticated hold no grant. An inbox starts inactive and with
-- no warm-up date, so adding a row sends nothing until staff set active = true and warmup_started_on.
-- Additive and idempotent.

create table if not exists public.outreach_mailboxes (
  id uuid primary key default gen_random_uuid(),
  address text not null unique check (address = lower(address) and address ~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$'),
  display_name text,
  active boolean not null default false,
  warmup_started_on date,
  daily_cap integer not null default 30 check (daily_cap between 0 and 50),
  sent_on date,
  sent_today integer not null default 0 check (sent_today >= 0),
  last_history_id text,
  last_synced_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.outreach_mailboxes add column if not exists last_history_id text;
alter table public.outreach_mailboxes add column if not exists last_synced_at timestamptz;

comment on table public.outreach_mailboxes is
  'EMAIL-107: Google Workspace inboxes founder cold outreach sends from (Gmail API, domain-wide delegation). Today''s cap is min(daily_cap, warm-up ramp 5/10/20/30 by week from warmup_started_on). sent_on/sent_today count today''s reserved sends (Pacific). last_history_id is the EMAIL-108 reply sync cursor. Service role only.';

alter table public.outreach_mailboxes enable row level security;
revoke all on public.outreach_mailboxes from public, anon, authenticated;
grant all on public.outreach_mailboxes to service_role;

-- The reply sync finds the conversation a Gmail reply belongs to by the outbound message's Gmail thread id,
-- which the sender stores in comms_messages.metadata.
create index if not exists comms_messages_gmail_thread_idx
  on public.comms_messages ((metadata->>'gmail_thread_id'))
  where metadata ? 'gmail_thread_id';
