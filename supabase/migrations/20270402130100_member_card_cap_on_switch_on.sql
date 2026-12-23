-- MEMBER CARDS: the cap also holds when a card is switched back ON (Path B, Device Studio). PROPOSAL:
-- drafted and tested on a disposable local database only (test/local-db/device_card_cap_switch_on.py).
-- See docs/LOYALTY.md "Member cards".
--
-- 20270402130000 holds the cap of 5 live cards per member and scope on a NEW card only. A card that is
-- switched off and on again was never counted: a member paused one card, had staff write another, and
-- switched the first back on, ending with 6. Two phones switching two paused cards on at the same
-- moment did the same with one place left.
--
-- This migration makes switching a card on go through the same check as writing one. It replaces the
-- body of member_cards_hold_cap() (same name, same lock key, same SQLSTATE 23514 'member_card_cap') so
-- it also runs when an existing row goes from off to on, and adds a second trigger for that update.
-- The row being switched on is not counted against itself. Switching a card off, locking a card to its
-- chip, and any update that leaves a live card live are not checked.
--
-- Existing rows are untouched. A member already over the cap keeps every card; they cannot switch one
-- more on until they are under it. No money moves. The cap number must match
-- SCANNER_LIMITS.cardsPerMember in lib/devices/store.ts; the local database test reads both.
--
-- Additive and idempotent. Needs 20270402130000 (it adds a trigger beside that file's own).
-- ROLLBACK:
--   drop trigger if exists member_cards_hold_cap_on_switch_on on public.member_cards;
--   then run 20270402130000 again to put the insert-only function body back.

begin;

create or replace function public.member_cards_hold_cap()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  live integer;
begin
  if not new.active then return new; end if;
  -- An update that leaves a live card live, in the same scope, adds nothing to count.
  if tg_op = 'UPDATE' and old.active
     and old.profile_id = new.profile_id
     and old.space_id is not distinct from new.space_id then
    return new;
  end if;
  perform pg_advisory_xact_lock(
    hashtextextended('member_cards_cap:' || new.profile_id::text || ':' || coalesce(new.space_id::text, 'frequency-wide'), 0)
  );
  select count(*) into live
    from public.member_cards
   where profile_id = new.profile_id
     and active
     and space_id is not distinct from new.space_id
     and id <> new.id;
  if live >= 5 then
    raise exception 'member_card_cap' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function public.member_cards_hold_cap() from public, anon, authenticated;
comment on function public.member_cards_hold_cap() is 'Device Studio: refuses a live member card past 5 in one scope (a member''s Frequency-wide cards, or one Space''s), whether it is newly written or switched back on, under a per-member, per-scope transaction lock so two writers cannot both pass. Mirrors SCANNER_LIMITS.cardsPerMember in lib/devices/store.ts.';

drop trigger if exists member_cards_hold_cap_on_switch_on on public.member_cards;
create trigger member_cards_hold_cap_on_switch_on
  before update of active, profile_id, space_id on public.member_cards
  for each row execute function public.member_cards_hold_cap();

commit;
