-- MEMBER CARDS: replacing a lost card (Path B, Membership Card). PROPOSAL: drafted and tested on a
-- disposable local database only (test/local-db/card_lifecycle.py). See docs/LOYALTY.md "Member cards".
--
-- Before this, "replacement" was two unrelated steps: the member switched the lost card off and staff
-- wrote another. Nothing tied the two, so the lost card could be switched back on next to its
-- replacement, and two staff could each hand out a replacement for the same lost card. This migration
-- makes the hand-over one database step:
--   * member_cards.slot_id: the place a card holds. Every card starts in its own slot. A replacement
--     moves into the slot of the card it replaces. member_cards_one_live_per_slot_idx allows one live
--     card per slot.
--   * member_cards.replaced_by / replaced_at: set on the lost card. member_cards_replaced_stays_off
--     refuses to switch a replaced card back on, whoever asks.
--   * replace_member_card(old, new): the one writer. It locks both rows, checks they belong to the same
--     member and the same scope (a personal card never takes a Space card's slot, or another Space's),
--     switches the old card off and moves the new one into its slot. Calling it again with the same pair
--     answers 'ok' and changes nothing; a second, different replacement for the same lost card is refused.
--
-- Service role only, like the tables (lib/member-cards holds the staff gate). No money moves. Existing
-- rows keep working: each gets its own slot and no replacement.
--
-- Additive and idempotent. ROLLBACK:
--   drop function if exists public.replace_member_card(uuid, uuid);
--   drop index if exists public.member_cards_one_live_per_slot_idx;
--   drop index if exists public.member_cards_replaced_by_idx;
--   alter table public.member_cards drop constraint if exists member_cards_replaced_stays_off;
--   alter table public.member_cards drop column if exists slot_id, drop column if exists replaced_by,
--     drop column if exists replaced_at;

begin;

-- A volatile default on ADD COLUMN is evaluated per existing row, so every card gets its own slot.
alter table public.member_cards add column if not exists slot_id uuid not null default gen_random_uuid();
alter table public.member_cards add column if not exists replaced_by uuid references public.member_cards(id) on delete set null;
alter table public.member_cards add column if not exists replaced_at timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'member_cards_replaced_stays_off' and conrelid = 'public.member_cards'::regclass) then
    alter table public.member_cards
      add constraint member_cards_replaced_stays_off check (replaced_by is null or active = false);
  end if;
end $$;

create unique index if not exists member_cards_one_live_per_slot_idx on public.member_cards(slot_id) where active;
-- One lost card per replacement, so a slot's history is a single line.
create unique index if not exists member_cards_replaced_by_idx on public.member_cards(replaced_by) where replaced_by is not null;

comment on column public.member_cards.slot_id is 'The place this card holds. A replacement moves into the slot of the card it replaces; one live card per slot (member_cards_one_live_per_slot_idx).';
comment on column public.member_cards.replaced_by is 'Set on a lost card: the card that replaced it. A replaced card can never be switched back on (member_cards_replaced_stays_off).';

create or replace function public.replace_member_card(p_old uuid, p_new uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.member_cards%rowtype;
  n public.member_cards%rowtype;
begin
  if p_old is null or p_new is null then return 'not_found'; end if;
  if p_old = p_new then return 'same_card'; end if;
  -- Lock both rows in one fixed order, so two opposite requests cannot deadlock.
  perform 1 from public.member_cards where id in (p_old, p_new) order by id for update;
  select * into o from public.member_cards where id = p_old;
  select * into n from public.member_cards where id = p_new;
  if o.id is null or n.id is null then return 'not_found'; end if;
  if o.replaced_by = p_new then return 'ok'; end if;
  if o.replaced_by is not null then return 'already_replaced'; end if;
  if o.profile_id <> n.profile_id
     or o.space_id is distinct from n.space_id
     or o.face_space_id is distinct from n.face_space_id then
    return 'mismatch';
  end if;
  if n.uid_hash is null then return 'new_not_written'; end if;
  if not n.active or n.replaced_by is not null then return 'new_not_live'; end if;
  if exists (select 1 from public.member_cards where replaced_by = p_new) then return 'new_in_use'; end if;

  -- The old card leaves the slot first, then the new one moves in.
  update public.member_cards
     set active = false, revoked_at = coalesce(revoked_at, now()), replaced_by = p_new, replaced_at = now()
   where id = p_old;
  update public.member_cards set slot_id = o.slot_id where id = p_new;
  return 'ok';
end $$;
revoke all on function public.replace_member_card(uuid, uuid) from public, anon, authenticated;
grant execute on function public.replace_member_card(uuid, uuid) to service_role;
comment on function public.replace_member_card(uuid, uuid) is 'Membership Card: the new card takes the lost card''s slot in one step. Same member and same scope only. Repeat-safe: the same pair answers ok again. Service role only; lib/member-cards/staff-actions.ts holds the staff gate.';

commit;
