-- SEC-084: a Space's private calendar link stops working when someone who could see it loses that access.
--
-- space_calendar_private_feeds.token is a bearer link: anyone holding it reads the Space team's private
-- calendar (entries, Pencils, Plan to-do dates) through /calendar/private/<token>, with no session. Every
-- content writer can read the live token (the settings page shows it so they can subscribe). Until now a
-- writer who was removed, suspended or moved down to viewer kept a working copy until someone pressed
-- "New link" by hand (Aikido AI review, Dec 2026).
--
-- The fix: the moment a person stops being able to write a Space's content, that Space's live private
-- feeds are revoked. The remaining team gets a fresh link the next time they open Calendar settings
-- (getPrivateCalendarFeed mints one when none is live). The cost is that subscribed calendars stop
-- updating until the team re-subscribes, which is the point: the old link is out of our hands.
--
-- Covered changes: a space_members row deleted, its role dropped below editor, or its status leaving
-- 'active'; spaces.owner_profile_id changing hands; and platform staff (web_role admin or janitor, who
-- can read every Space's feed row) losing that role, being deactivated, or losing their profile. A staff change revokes every live
-- feed, because staff could have copied any of them. Additive and idempotent.

create or replace function private.revoke_space_private_feeds(p_space_id uuid)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.space_calendar_private_feeds
     set revoked_at = now()
   where space_id = p_space_id
     and revoked_at is null;
$$;

revoke all on function private.revoke_space_private_feeds(uuid) from public, anon, authenticated;

create or replace function private.trg_space_members_revoke_private_feeds()
returns trigger
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_was_writer boolean := old.status = 'active' and old.role in ('editor', 'moderator', 'admin');
  v_is_writer  boolean := false;
begin
  if tg_op = 'UPDATE' then
    v_is_writer := new.status = 'active' and new.role in ('editor', 'moderator', 'admin')
                   and new.space_id = old.space_id and new.profile_id = old.profile_id;
  end if;
  if v_was_writer and not v_is_writer then
    perform private.revoke_space_private_feeds(old.space_id);
  end if;
  return null;
end;
$$;

revoke all on function private.trg_space_members_revoke_private_feeds() from public, anon, authenticated;

drop trigger if exists space_members_revoke_private_feeds on public.space_members;
create trigger space_members_revoke_private_feeds
  after update of role, status, space_id, profile_id or delete on public.space_members
  for each row execute function private.trg_space_members_revoke_private_feeds();

create or replace function private.trg_spaces_owner_revoke_private_feeds()
returns trigger
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
begin
  if old.owner_profile_id is not null and new.owner_profile_id is distinct from old.owner_profile_id then
    perform private.revoke_space_private_feeds(new.id);
  end if;
  return null;
end;
$$;

revoke all on function private.trg_spaces_owner_revoke_private_feeds() from public, anon, authenticated;

drop trigger if exists spaces_owner_revoke_private_feeds on public.spaces;
create trigger spaces_owner_revoke_private_feeds
  after update of owner_profile_id on public.spaces
  for each row execute function private.trg_spaces_owner_revoke_private_feeds();

create or replace function private.trg_profiles_staff_revoke_private_feeds()
returns trigger
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
begin
  if old.web_role in ('admin', 'janitor')
     and (tg_op = 'DELETE'
       or (new.web_role is distinct from old.web_role and new.web_role not in ('admin', 'janitor'))
       or (old.is_active is true and new.is_active is false)) then
    update public.space_calendar_private_feeds set revoked_at = now() where revoked_at is null;
  end if;
  return null;
end;
$$;

revoke all on function private.trg_profiles_staff_revoke_private_feeds() from public, anon, authenticated;

drop trigger if exists profiles_staff_revoke_private_feeds on public.profiles;
create trigger profiles_staff_revoke_private_feeds
  after update of web_role, is_active or delete on public.profiles
  for each row execute function private.trg_profiles_staff_revoke_private_feeds();
