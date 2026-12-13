-- LIVE-3710 (owner 2026-12-13): every person on the Team has a team profile. Their chart (astrology, Human
-- Design, Chinese zodiac) writes most of it from the birth details they already keep on their own match
-- settings; this table holds only their answers to six short questions (the work stages that light them up
-- and drain them, how to ask them, best hours, hours a week, why they are here, one thing never to do).
--
--   team_profiles    one row per person, their own answers; the whole Team reads the profile (owner card 12-13)
--
-- Birth data never lands here: it stays on member_match_prefs, owner-only.
-- Service role only (lib/team/profile.ts behind the session and Team checks): RLS on, no policies, anon and
-- authenticated revoked. Additive and idempotent. House style: no em or en dashes.

begin;

create table if not exists public.team_profiles (
  profile_id  uuid primary key references public.profiles(id) on delete cascade,
  answers     jsonb not null default '{}'::jsonb check (jsonb_typeof(answers) = 'object' and pg_column_size(answers) <= 8000),
  updated_at  timestamptz not null default now()
);

comment on table public.team_profiles is 'LIVE-3710: a Team member''s answers to the six team profile questions. Service role only.';

alter table public.team_profiles enable row level security;
revoke all on table public.team_profiles from public, anon, authenticated;
grant all on public.team_profiles to service_role;

commit;
