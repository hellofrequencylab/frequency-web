-- LIVE-4402 (owner 2026-12-17, Birth Chart Resonance: "Implement every suggested improvement and recommendation",
-- "Fill this system out completely. Keep it on for teams but off for members for now"). Two additions:
--
--   team_checkins                          one row per Team member per week (the Monday it starts, home time
--                                          zone): energy 1 to 5, what felt heavy, what would help. The
--                                          questions are tuned to how they decide. Team admins read them on
--                                          /admin/team. Service role only: RLS on, no policies, anon and
--                                          authenticated revoked (lib/team/checkins.ts behind the session and
--                                          the Team tag check).
--   member_match_prefs.chart_resonance_opt_in
--                                          the member lets their chart shape who Resonance suggests (owner
--                                          card: one signal, up to 30 percent). Off by default.
--   member_match_prefs.chart_public        the member shows a chart chip (Sun, Moon, Rising, Human Design
--                                          type) on their profile (owner card: nothing unless they turn it
--                                          on). Off by default. Birth date, time and place are never shown.
--
-- member_match_prefs keeps its owner-only policies (read own, insert own, update own); the new columns ride
-- on them. Birth details stay owner-only. Additive and idempotent. House style: no em or en dashes.

begin;

create table if not exists public.team_checkins (
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  week_start  date not null,
  energy      smallint not null check (energy between 1 and 5),
  heavy       text not null default '' check (char_length(heavy) <= 500),
  need        text not null default '' check (char_length(need) <= 500),
  updated_at  timestamptz not null default now(),
  primary key (profile_id, week_start)
);

create index if not exists team_checkins_week_idx on public.team_checkins (week_start);

comment on table public.team_checkins is 'LIVE-4402: a Team member''s weekly check-in (energy, heavy, need). Service role only.';

alter table public.team_checkins enable row level security;
revoke all on table public.team_checkins from public, anon, authenticated;
grant all on public.team_checkins to service_role;

alter table public.member_match_prefs add column if not exists chart_resonance_opt_in boolean not null default false;
alter table public.member_match_prefs add column if not exists chart_public boolean not null default false;

comment on column public.member_match_prefs.chart_resonance_opt_in is 'LIVE-4402: the member lets their birth chart shape Resonance matches (both sides must opt in). Off by default.';
comment on column public.member_match_prefs.chart_public is 'LIVE-4402: the member shows a chart chip (Sun, Moon, Rising, Human Design type) on their profile. Never the birth date, time or place.';

commit;
