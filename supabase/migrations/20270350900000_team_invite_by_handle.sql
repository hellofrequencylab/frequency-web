-- A team invite made by picking a member remembers who was picked (LIVE-4725).
--
-- The invite is still addressed to that member's sign-in email, because accepting it checks that address. The
-- team page then listed the address to the person who had only searched a handle. With this column the page
-- shows the member's name and handle, and the address stays on the server.
--
-- Deleting the account deletes its invites: a kept row would fall back to showing the address.
--
-- It also closes the table to signed-in callers. Its rules let anyone who may edit the Space read every address
-- and link and change a pending invite, so an Editor could raise one to Admin and accept it from a second
-- account. The app reads and writes this table on the server only, behind the owner and admin check.
-- Additive and safe to run twice. Apply before the code: the code reads the column.
-- ROLLBACK: alter table public.space_invites drop column invited_profile_id;
--           grant select, insert, update, delete on public.space_invites to authenticated;

begin;

alter table public.space_invites
  add column if not exists invited_profile_id uuid references public.profiles(id) on delete cascade;

create index if not exists space_invites_invited_profile_id_idx
  on public.space_invites (invited_profile_id) where invited_profile_id is not null;

revoke all on table public.space_invites from public, anon, authenticated;
grant all on table public.space_invites to service_role;

commit;
