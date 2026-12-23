-- MEMBER HANDLE HISTORY. PROPOSAL: a local draft, applied to no real database.
--
-- A printed code, a shared link and an @mention all store a member's handle (/spotlight/<handle>,
-- /people/<handle>). Until now a rename made every one of them answer "not found", and the handle was free
-- the same second, so the next member to take it inherited the first member's printed codes and mentions.
-- (Path B checkpoint 4, section 7, "Member handle history". Spaces already have the same thing:
-- 20270348650000_space_slug_history.sql.)
--
-- WHAT A MEMBER GETS
--   * A handle they gave up stays theirs for 365 days. For that year the old address forwards to their
--     current one (lib/profiles/public-profile.ts, currentHandleForOldHandle), and nobody else can take it.
--   * They can take an old handle back at any time; it leaves the history when they do.
--   * After the year the forward stops (the address answers "not found") and the handle is free again.
--     The window is one number, RESERVED_DAYS below, mirrored as HANDLE_RESERVATION_DAYS in the app.
--   * When an account is deleted, its handle and every handle it still held are kept out of circulation
--     for the same year and forward nowhere, so a new member cannot step into the old one's links.
--
-- WHERE THE RULE LIVES: in triggers on profiles, not in one app function, because a handle is written
-- from several places (settings, onboarding, the profile API, the sign-up trigger) and under the member's
-- own session. Every one of them gets the same rule, and a refusal is the same 23505 they already turn
-- into "That handle is already taken." Each handle is locked for the length of the write, so "A gives up
-- x" and "B takes x" cannot both win.
--
-- Service-role only table (RLS on, no policy). The trigger functions are SECURITY DEFINER because the
-- member's own session, which has no grant on the history, is what fires them.
--
-- Existing rows are untouched: handles given up before this migration were never recorded and stay free.
-- Additive and idempotent.
-- ROLLBACK:
--   drop trigger if exists profiles_handle_history_on_write on public.profiles;
--   drop trigger if exists profiles_handle_history_on_delete on public.profiles;
--   drop function if exists public.profiles_handle_history_on_write();
--   drop function if exists public.profiles_handle_history_on_delete();
--   drop function if exists public.release_profile_handle(text);
--   drop table if exists public.profile_handle_history;
--   then run 20240204000000's handle_is_available again to put the one-line body back.

begin;

create table if not exists public.profile_handle_history (
  old_handle     text primary key check (length(old_handle) between 1 and 80),
  -- Who gave it up. Null once that account is deleted: the handle stays reserved and forwards nowhere.
  profile_id     uuid references public.profiles(id) on delete set null,
  released_at    timestamptz not null default now(),
  reserved_until timestamptz not null
);
create index if not exists profile_handle_history_profile_id_idx
  on public.profile_handle_history (profile_id) where profile_id is not null;

alter table public.profile_handle_history enable row level security;
revoke all on table public.profile_handle_history from public;
revoke all on table public.profile_handle_history from anon, authenticated;
grant select, insert, update, delete on public.profile_handle_history to service_role;
comment on table public.profile_handle_history is
  'Handles members gave up. For 365 days an old handle forwards to its former holder and nobody else can take it; a deleted account''s handles are held for the same time and forward nowhere. Service-role only (RLS on, no policy).';

create or replace function public.profiles_handle_history_on_write()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  -- RESERVED_DAYS: how long a handle stays with the member who gave it up.
  reserved_days constant integer := 365;
  held_by uuid;
  held_until timestamptz;
  leaving text := case when tg_op = 'UPDATE' then old.handle else null end;
  first_lock text;
  second_lock text;
begin
  if new.handle is null or (tg_op = 'UPDATE' and new.handle is not distinct from old.handle) then
    return new;
  end if;
  -- Lock both handles in one order, so two renames that cross each other wait instead of deadlocking,
  -- and a member taking a handle waits for the member giving it up.
  first_lock := least(new.handle, coalesce(leaving, new.handle));
  second_lock := greatest(new.handle, coalesce(leaving, new.handle));
  perform pg_advisory_xact_lock(hashtextextended('profile_handle:' || first_lock, 0));
  if second_lock <> first_lock then
    perform pg_advisory_xact_lock(hashtextextended('profile_handle:' || second_lock, 0));
  end if;

  select h.profile_id, h.reserved_until into held_by, held_until
    from public.profile_handle_history h where h.old_handle = new.handle;
  if found then
    if held_by is distinct from new.id and held_until > now() then
      raise exception 'Handle reserved' using errcode = '23505';
    end if;
    -- Their own handle coming back, or a reservation that has run out: it leaves the history.
    delete from public.profile_handle_history h where h.old_handle = new.handle;
  end if;

  if tg_op = 'UPDATE' and leaving is not null then
    insert into public.profile_handle_history (old_handle, profile_id, released_at, reserved_until)
    values (leaving, new.id, now(), now() + make_interval(days => reserved_days))
    on conflict (old_handle) do update
      set profile_id = excluded.profile_id, released_at = excluded.released_at, reserved_until = excluded.reserved_until;
  end if;
  return new;
end $$;
revoke all on function public.profiles_handle_history_on_write() from public, anon, authenticated;
comment on function public.profiles_handle_history_on_write() is
  'Member handle history: refuses a handle another member gave up in the last 365 days (23505), remembers the handle a member is leaving, and clears a handle a member takes back. Runs on every profiles insert and handle change.';

drop trigger if exists profiles_handle_history_on_write on public.profiles;
create trigger profiles_handle_history_on_write
  before insert or update of handle on public.profiles
  for each row execute function public.profiles_handle_history_on_write();

create or replace function public.profiles_handle_history_on_delete()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  reserved_days constant integer := 365;
begin
  if old.handle is not null then
    perform pg_advisory_xact_lock(hashtextextended('profile_handle:' || old.handle, 0));
    -- profile_id stays null: the account is going, so the handle forwards nowhere.
    insert into public.profile_handle_history (old_handle, profile_id, released_at, reserved_until)
    values (old.handle, null, now(), now() + make_interval(days => reserved_days))
    on conflict (old_handle) do update
      set profile_id = null, released_at = excluded.released_at, reserved_until = excluded.reserved_until;
  end if;
  return old;
end $$;
revoke all on function public.profiles_handle_history_on_delete() from public, anon, authenticated;
comment on function public.profiles_handle_history_on_delete() is
  'Member handle history: when an account is deleted its handle is held for 365 days and forwards nowhere, so a new member cannot inherit its links.';

drop trigger if exists profiles_handle_history_on_delete on public.profiles;
create trigger profiles_handle_history_on_delete
  before delete on public.profiles
  for each row execute function public.profiles_handle_history_on_delete();

-- Staff release, for a handle held by mistake (a test account, a typo). Not called by the app.
create or replace function public.release_profile_handle(p_handle text)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  delete from public.profile_handle_history h where h.old_handle = p_handle;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function public.release_profile_handle(text) from public;
revoke all on function public.release_profile_handle(text) from anon, authenticated;
grant execute on function public.release_profile_handle(text) to service_role;
comment on function public.release_profile_handle(text) is
  'Member handle history: frees one held handle before its 365 days are up. Service-role only, for staff use.';

-- The sign-up and settings "is this handle free" check now says no for a handle someone else still
-- holds, so a member is told before they submit instead of at the write. A member's own old handle
-- reads as free to them. Same name, same arguments, same callers (app/api/check-handle/route.ts).
create or replace function public.handle_is_available(check_handle text)
returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.profiles p where p.handle = check_handle)
     and not exists (
       select 1 from public.profile_handle_history h
        where h.old_handle = check_handle
          and h.reserved_until > now()
          and not exists (
            select 1 from public.profiles me
             where me.id = h.profile_id and me.auth_user_id = (select auth.uid())
          )
     );
$$;
revoke all on function public.handle_is_available(text) from public, anon, authenticated;
grant execute on function public.handle_is_available(text) to anon, authenticated, service_role;

commit;
