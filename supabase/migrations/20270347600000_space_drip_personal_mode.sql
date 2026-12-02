-- PERSONAL DRIP SEQUENCES AND STOP RULES (LIVE-2930, owner ask 2026-12-02).
--
-- A Space drip sequence can now run in one of two modes:
--   'marketing' (the default, every existing sequence) sends each step through the Space campaign
--               seam at the marketing consent bar, exactly as before.
--   'personal'  sends each step one to one from a person, through the Space conversation path, at the
--               transactional consent bar, from the separate outreach sending subdomain
--               (OUTREACH_FROM_DOMAIN), inside a Tue to Thu 8 to 10am Pacific window, capped per Space
--               per Pacific day (daily_cap, 1 to 30, default 30 in code).
-- from_name is the person the personal email is from (null = the Space sender). A personal step with
-- reply_in_thread = true is sent as a reply in the conversation the first step opened.
--
-- An enrollment now remembers its conversation (conversation_id), why it stopped (stop_reason: replied,
-- booked, claimed, unsubscribed, bounced, ...), an optional personal line for the first email
-- (personal_line) and a free context bag (context: the thread's Message-ID and later per-lead facts).
--
-- Additive + idempotent: new nullable columns, or NOT NULL with a default, so every existing row keeps
-- its behaviour. No backfill.
--
-- APPLY AFTER MERGE, never before (docs/DATABASE.md). The code reads every new column fail-safe: until
-- this is applied a sequence reads as 'marketing' and the personal fields cannot save.
--
-- ROLLBACK:
--   alter table public.space_drip_sequences drop column if exists mode, drop column if exists from_name,
--     drop column if exists daily_cap;
--   alter table public.space_drip_steps drop column if exists reply_in_thread;
--   alter table public.space_drip_enrollments drop column if exists conversation_id,
--     drop column if exists stop_reason, drop column if exists personal_line, drop column if exists context;

alter table public.space_drip_sequences
  add column if not exists mode text not null default 'marketing',
  add column if not exists from_name text,
  add column if not exists daily_cap int;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'space_drip_sequences_mode_check'
      and conrelid = 'public.space_drip_sequences'::regclass
  ) then
    alter table public.space_drip_sequences
      add constraint space_drip_sequences_mode_check
      check (mode in ('marketing', 'personal'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'space_drip_sequences_daily_cap_check'
      and conrelid = 'public.space_drip_sequences'::regclass
  ) then
    alter table public.space_drip_sequences
      add constraint space_drip_sequences_daily_cap_check
      check (daily_cap is null or (daily_cap >= 1 and daily_cap <= 30));
  end if;
end $$;

alter table public.space_drip_steps
  add column if not exists reply_in_thread boolean not null default false;

alter table public.space_drip_enrollments
  add column if not exists conversation_id uuid,
  add column if not exists stop_reason text,
  add column if not exists personal_line text,
  add column if not exists context jsonb not null default '{}'::jsonb;

-- The reply stop looks an enrollment up by its conversation.
create index if not exists space_drip_enrollments_conversation_idx
  on public.space_drip_enrollments (conversation_id)
  where conversation_id is not null;

comment on column public.space_drip_sequences.mode is
  'marketing = the Space campaign seam at the marketing consent bar (default); personal = one to one through the conversation path at the transactional bar, Tue to Thu 8 to 10am Pacific, capped per day (LIVE-2930).';
comment on column public.space_drip_sequences.from_name is
  'The person a personal sequence is from (the From display name). Null = the Space sender.';
comment on column public.space_drip_sequences.daily_cap is
  'Most personal sends per Space per Pacific day. Null = the code default (30, also the ceiling).';
comment on column public.space_drip_steps.reply_in_thread is
  'Personal mode: send this step as a reply in the conversation the first step opened.';
comment on column public.space_drip_enrollments.conversation_id is
  'Personal mode: the conversation the first step opened. An inbound reply into it stops the enrollment.';
comment on column public.space_drip_enrollments.stop_reason is
  'Why the enrollment stopped: replied, booked, claimed, unsubscribed, bounced, complaint, or a send refusal.';
comment on column public.space_drip_enrollments.personal_line is
  'An optional one-line personal opener for this lead.';
comment on column public.space_drip_enrollments.context is
  'Per-enrollment facts (the thread Message-ID, lead facts). Free-form jsonb.';
