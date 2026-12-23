-- Airwaves: saved episodes that follow the account (Listen bookmarks on a different device).
--
-- PROPOSAL. Drafted on the Path B branch and tested on a disposable local PostgreSQL only
-- (test/local-db/airwaves_saved_episodes.py). Not applied anywhere.
--
-- Until now a saved episode lived only in one browser's localStorage, so a member who signed in on
-- another device found an empty Listen page. This table keeps the pointer per profile.
--
-- A ROW IS A POINTER, NEVER A PLAYBACK GRANT. Listen rechecks the episode, its show, the Space and
-- the file on every load (lib/airwaves/saved.ts), so a saved row for a withdrawn or restricted
-- episode plays nothing. That is also why recording_id carries NO foreign key: when an episode is
-- deleted the row stays, and Listen shows the title the member saved with a plain "no longer
-- available" line in place of a silent gap. title and show_title are a snapshot the SERVER took at
-- save time from an episode that was public then; the browser never supplies them.
--
-- SERVICE-ROLE ONLY, the Airwaves posture (recordings, podcast_shows): RLS on, no policy, default
-- grants revoked. Every read and write goes through the admin client behind the signed-in profile.
--
-- THE SAVE IS A FUNCTION because two rules must hold under concurrent requests from two devices:
--   1. saving the same episode twice keeps ONE row (primary key, on conflict);
--   2. a profile holds at most 200 saved episodes. Counting in one request and inserting in the
--      next lets two devices both pass the count, so the count and the insert run under one
--      per-profile advisory lock.
--
-- ADDITIVE + IDEMPOTENT, safe to re-run.
-- ROLLBACK:
--   drop function if exists public.airwaves_save_episode(uuid, uuid, text, text);
--   drop table if exists public.airwaves_saved_episodes;

create table if not exists public.airwaves_saved_episodes (
  profile_id   uuid not null references public.profiles(id) on delete cascade,
  recording_id uuid not null,
  title        text,
  show_title   text,
  saved_at     timestamptz not null default now(),
  primary key (profile_id, recording_id)
);

create index if not exists airwaves_saved_episodes_profile_saved_idx
  on public.airwaves_saved_episodes (profile_id, saved_at, recording_id);

alter table public.airwaves_saved_episodes enable row level security;
-- No policies: service-role only (deliberate deny-all, scripts/rls-deny-all.txt).
revoke all on table public.airwaves_saved_episodes from anon, authenticated;

comment on table public.airwaves_saved_episodes is
  'Airwaves saved episodes per profile (Listen bookmarks across devices). A pointer, never a '
  'playback grant: Listen rechecks access on every load. recording_id has no FK on purpose, so a '
  'deleted episode still reads as unavailable. Service-role only (RLS on, no policy).';

-- Save one episode for one profile. Returns true when the row exists afterwards (new or already
-- saved) and false when the profile is at its limit. A repeat keeps the first saved_at and fills a
-- missing title snapshot, so a retry never reorders the list or blanks a label.
create or replace function public.airwaves_save_episode(
  p_profile uuid,
  p_recording uuid,
  p_title text default null,
  p_show_title text default null
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  held int;
begin
  if p_profile is null or p_recording is null then
    return false;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('airwaves_saved:' || p_profile::text, 0));

  update public.airwaves_saved_episodes
     set title = coalesce(nullif(btrim(p_title), ''), title),
         show_title = coalesce(nullif(btrim(p_show_title), ''), show_title)
   where profile_id = p_profile and recording_id = p_recording;
  if found then
    return true;
  end if;

  select count(*) into held from public.airwaves_saved_episodes where profile_id = p_profile;
  if held >= 200 then
    return false;
  end if;

  insert into public.airwaves_saved_episodes (profile_id, recording_id, title, show_title)
  values (p_profile, p_recording, left(nullif(btrim(p_title), ''), 200), left(nullif(btrim(p_show_title), ''), 200))
  on conflict (profile_id, recording_id) do nothing;
  return true;
end;
$$;

revoke all on function public.airwaves_save_episode(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.airwaves_save_episode(uuid, uuid, text, text) to service_role;
