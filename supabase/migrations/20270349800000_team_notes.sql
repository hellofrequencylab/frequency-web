-- LIVE-3724 (owner 2026-12-14): notes on a teammate's profile, for supporting them ("notes" on the Team and HR
-- dashboard concept). Owner 16:23Z: a note is visible to the writer's role and every role above it, peers at the
-- same role included (everyone on the Team shares each teammate). Ranks: 1 teammate, 2 admin, 3 Janitor. The
-- writer's rank is kept on the note, so a later promotion of the writer never hides or widens an old note.
--
--   team_notes    one row per note: who it is about (a profile id, or "contact:<id>" for a teammate with no
--                 account yet), who wrote it, their rank when they wrote it, and the text
--
-- Service role only (lib/team/notes.ts behind requireAdmin and the rank check): RLS on, no
-- policies, anon and authenticated revoked. Additive and idempotent. House style: no em or en dashes.

begin;

create table if not exists public.team_notes (
  id                 uuid primary key default gen_random_uuid(),
  subject_id         text not null check (char_length(subject_id) between 36 and 44),
  author_profile_id  uuid not null references public.profiles(id) on delete cascade,
  author_rank        smallint not null check (author_rank between 1 and 3),
  body               text not null check (char_length(body) between 1 and 4000),
  created_at         timestamptz not null default now()
);

create index if not exists team_notes_subject_idx on public.team_notes (subject_id, author_rank, created_at desc);
create index if not exists team_notes_author_idx on public.team_notes (author_profile_id);

comment on table public.team_notes is 'LIVE-3724: private notes on a Team member, visible to the writer''s rank and above. Service role only.';

alter table public.team_notes enable row level security;
revoke all on table public.team_notes from public, anon, authenticated;
grant all on public.team_notes to service_role;

commit;
