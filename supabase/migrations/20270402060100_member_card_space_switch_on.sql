-- MEMBER CARDS: a Space switches back on a card its holder switched off (Path B, Membership Card,
-- owner decision 6A, 21 Dec). PROPOSAL: drafted and tested on a disposable local database only
-- (test/local-db/card_space_switch_on.py). See docs/LOYALTY.md "Member cards".
--
-- A member can switch off a card a Space issued for its counter (the lost-card switch) but cannot
-- switch it back on, because the Space may also have revoked it and the row did not say who switched
-- it off. Nothing on the Space's side could switch it back on either, so a found card stayed dead.
-- This migration adds the missing half:
--   * member_cards.paused_by_holder_at: set by the holder's own switch-off, and only by it. A trigger
--     keeps it honest: it is cleared when the card comes back on, and cleared when anyone else
--     switches the card off afterwards (a Space revoke after the holder's pause is a revoke). A card
--     switched off before this migration has no mark and counts as revoked.
--   * member_cards.switched_on_by / switched_on_at: the Space staffer who last switched it back on.
--   * space_switch_member_card_on(card, space, actor): the one writer. It locks the row, checks the
--     card was issued by that Space, was not replaced, and was switched off by its holder, counts the
--     member's live cards at that Space under the same lock the cap triggers use (20270402130000),
--     then switches it on and records the staffer. A card that is already on answers 'ok' and keeps
--     the first staffer, so a second press, or a second staffer at the same moment, changes nothing.
--     Answers: ok, not_found (unknown, or another Space's), replaced, revoked, cap.
--
-- Service role only, like the table. WHO may call it is decided by the app on every call
-- (scannerOwnerGate in lib/devices/store.ts: the Space's own team, with the check-in role). No money
-- moves. Existing rows keep working.
--
-- Additive and idempotent. Needs 20270402060000 (replaced_by). ROLLBACK:
--   drop function if exists public.space_switch_member_card_on(uuid, uuid, uuid);
--   drop trigger if exists member_cards_track_holder_pause on public.member_cards;
--   drop function if exists public.member_cards_track_holder_pause();
--   alter table public.member_cards drop column if exists paused_by_holder_at,
--     drop column if exists switched_on_by, drop column if exists switched_on_at;

begin;

alter table public.member_cards add column if not exists paused_by_holder_at timestamptz;
alter table public.member_cards add column if not exists switched_on_by uuid references public.profiles(id) on delete set null;
alter table public.member_cards add column if not exists switched_on_at timestamptz;

comment on column public.member_cards.paused_by_holder_at is 'Set when the holder switched this card off themselves. Only such a card can be switched back on by the Space that issued it (space_switch_member_card_on). Cleared when the card comes on, or when anyone else switches it off.';
-- The key to profiles is followed when a staffer's profile is removed (on delete set null), so it is indexed
-- like every other attribution column (scripts/check-fk-indexes.mjs). Most cards never carry one.
create index if not exists member_cards_switched_on_by_idx on public.member_cards (switched_on_by) where switched_on_by is not null;

comment on column public.member_cards.switched_on_by is 'The Space staffer who last switched this card back on after its holder switched it off.';

create or replace function public.member_cards_track_holder_pause()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.active then
    new.paused_by_holder_at := null;
  elsif new.paused_by_holder_at is not distinct from old.paused_by_holder_at
        and new.revoked_at is distinct from old.revoked_at then
    -- Switched off again by a writer that names no holder mark: the Space or staff. That is a revoke.
    new.paused_by_holder_at := null;
  end if;
  return new;
end $$;
revoke all on function public.member_cards_track_holder_pause() from public, anon, authenticated;
comment on function public.member_cards_track_holder_pause() is 'Membership Card: keeps member_cards.paused_by_holder_at true to its name. Cleared when the card comes on and when a later switch-off does not come from the holder.';

drop trigger if exists member_cards_track_holder_pause on public.member_cards;
create trigger member_cards_track_holder_pause
  before update of active, revoked_at, paused_by_holder_at on public.member_cards
  for each row execute function public.member_cards_track_holder_pause();

create or replace function public.space_switch_member_card_on(p_card uuid, p_space uuid, p_actor uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.member_cards%rowtype;
  live integer;
begin
  if p_card is null or p_space is null or p_actor is null then return 'not_found'; end if;
  select * into c from public.member_cards where id = p_card and space_id = p_space for update;
  if c.id is null then return 'not_found'; end if;
  if c.replaced_by is not null then return 'replaced'; end if;
  if c.active then return 'ok'; end if;
  if c.paused_by_holder_at is null then return 'revoked'; end if;
  -- The cap triggers' own lock key (20270402130000), so a new card and a switch-on take turns.
  perform pg_advisory_xact_lock(
    hashtextextended('member_cards_cap:' || c.profile_id::text || ':' || c.space_id::text, 0)
  );
  select count(*) into live
    from public.member_cards
   where profile_id = c.profile_id
     and active
     and space_id = c.space_id
     and id <> c.id;
  if live >= 5 then return 'cap'; end if;
  update public.member_cards
     set active = true, revoked_at = null, switched_on_by = p_actor, switched_on_at = now()
   where id = p_card;
  return 'ok';
end $$;
revoke all on function public.space_switch_member_card_on(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.space_switch_member_card_on(uuid, uuid, uuid) to service_role;
comment on function public.space_switch_member_card_on(uuid, uuid, uuid) is 'Membership Card: the Space that issued a card switches it back on after its holder switched it off. Never a revoked or replaced card, never another Space''s, never past 5 live cards. Repeat-safe. Records the staffer. Service role only; lib/devices/store.ts holds the Space team gate.';

commit;
