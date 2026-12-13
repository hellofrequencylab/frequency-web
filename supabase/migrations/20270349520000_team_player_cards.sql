-- LIVE-3710 (owner 2026-12-13, Player System phases 1 and 2): each person on the Team writes a Player Card
-- (how to work with them, how they decide, how they like to be asked, best hours, weekly capacity, why they
-- are here, energy for five work stages, growth edge), and answers a three-minute weekly PULSE check-in.
--
--   team_player_cards    one card per person, their own words; the whole Team reads it (owner card 12-13)
--   team_checkins        one check-in per person per week (week_start = the Monday), read by Team leads
--
-- Birth data never lands here: astrology and Human Design stay on member_match_prefs, owner-only, and only
-- lines a person accepts from a lens ever reach their card (lens_lines).
-- Service role only (lib/team/player.ts behind the session and Team checks): RLS on, no policies, anon and
-- authenticated revoked. Additive and idempotent. House style: no em or en dashes.

begin;

create table if not exists public.team_player_cards (
  profile_id  uuid primary key references public.profiles(id) on delete cascade,
  card        jsonb not null default '{}'::jsonb check (jsonb_typeof(card) = 'object' and pg_column_size(card) <= 16000),
  updated_at  timestamptz not null default now()
);

create table if not exists public.team_checkins (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  week_start  date not null,
  energy      smallint not null check (energy between 1 and 5),
  answers     jsonb not null default '{}'::jsonb check (jsonb_typeof(answers) = 'object' and pg_column_size(answers) <= 8000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (profile_id, week_start)
);

create index if not exists team_checkins_week_idx on public.team_checkins (week_start);

comment on table public.team_player_cards is 'LIVE-3710: a Team member''s Player Card in their own words. Service role only.';
comment on table public.team_checkins is 'LIVE-3710: weekly PULSE check-in, one per person per week. Service role only.';

alter table public.team_player_cards enable row level security;
alter table public.team_checkins enable row level security;
revoke all on table public.team_player_cards from public, anon, authenticated;
revoke all on table public.team_checkins from public, anon, authenticated;
grant all on public.team_player_cards to service_role;
grant all on public.team_checkins to service_role;

commit;
