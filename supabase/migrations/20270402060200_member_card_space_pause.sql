-- MEMBER CARDS: a Space's own on/off switch for its team cards does not undo a revoke (Path B,
-- Membership Card, round 5). PROPOSAL: drafted and tested on a disposable local database only
-- (test/local-db/card_team_switch.py). See docs/LOYALTY.md "Member cards".
--
-- A card registered to a Space (face_space_id set, a team card) can go off through two doors:
--   * the Space's own switch under Check in, Cards (LIVE-1297, switchSpaceCard in
--     lib/member-cards/store.ts), which is an on/off switch for a card that went missing; and
--   * Revoke under Check in, Counter scanners (revokeMemberCard in lib/devices/store.ts), which
--     asks "It stops working for good."
-- Both wrote the same thing (active false, revoked_at), so the switch could bring a revoked card
-- back on. This migration lets the row say which door switched it off:
--   * member_cards.paused_by_space_at: set by the Space's own switch-off, and only by it.
--   * member_cards_track_space_pause(): keeps it honest. Only a team card carries it, and only from
--     the moment it goes from on to off. It is cleared when the card comes on, when the card is
--     replaced, and when anyone switches the card off again without naming it (a revoke after a
--     pause is a revoke). An off card can never be given the mark afterwards, so a revoke cannot
--     be turned into a pause.
-- The app then switches a team card on only when it carries the mark. The cap of 5 live cards
-- (20270402130100) and "a replaced card stays off" (20270402060000) hold as before.
--
-- EXISTING ROWS. Until now every off team card that was not replaced could be switched back on by
-- its Space. So that no Space loses a card it only paused, the first run marks those cards as
-- paused. From then on a revoke is final. The backfill runs only in the run that adds the column,
-- so running this file again marks nothing. To make the past strict instead (every team card that
-- is off today stays off for good), run after it:
--   update public.member_cards set paused_by_space_at = null where not active;
--
-- Service role only, like the table. No money moves.
--
-- Additive and idempotent. Stands alone; written to sit beside 20270402060000 and 20270402060100.
-- ROLLBACK:
--   drop trigger if exists member_cards_track_space_pause on public.member_cards;
--   drop function if exists public.member_cards_track_space_pause();
--   alter table public.member_cards drop column if exists paused_by_space_at;

begin;

do $$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'member_cards' and column_name = 'paused_by_space_at'
  ) then
    alter table public.member_cards add column paused_by_space_at timestamptz;
    -- What each Space can do today stays what it can do: an off team card that was not replaced.
    if exists (
      select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'member_cards' and column_name = 'replaced_by'
    ) then
      execute 'update public.member_cards set paused_by_space_at = coalesce(revoked_at, now())
                where face_space_id is not null and not active and replaced_by is null';
    else
      update public.member_cards set paused_by_space_at = coalesce(revoked_at, now())
       where face_space_id is not null and not active;
    end if;
  end if;
end $$;

comment on column public.member_cards.paused_by_space_at is 'Set when the Space switched its own team card off with its on/off switch. Only such a card can be switched back on by that Space. Cleared when the card comes on, is replaced, or is switched off again by a writer that does not name it (a revoke).';

create or replace function public.member_cards_track_space_pause()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.paused_by_space_at := null;
    return new;
  end if;
  if new.active or new.face_space_id is null or to_jsonb(new) ->> 'replaced_by' is not null then
    new.paused_by_space_at := null;
  elsif old.active then
    -- Going off now: the writer's own word stands. The Space's switch names the mark, a revoke does not.
    null;
  elsif new.paused_by_space_at is distinct from old.paused_by_space_at and new.paused_by_space_at is not null then
    -- Already off: a revoke is never turned into a pause afterwards.
    new.paused_by_space_at := old.paused_by_space_at;
  elsif new.revoked_at is distinct from old.revoked_at then
    -- Switched off again by a writer that names no mark. That is a revoke.
    new.paused_by_space_at := null;
  end if;
  return new;
end $$;
revoke all on function public.member_cards_track_space_pause() from public, anon, authenticated;
comment on function public.member_cards_track_space_pause() is 'Membership Card: keeps member_cards.paused_by_space_at true to its name. Only a team card that its Space switched off with its own switch carries it; a revoke, a replacement or coming back on clears it, and an off card can never gain it.';

drop trigger if exists member_cards_track_space_pause on public.member_cards;
create trigger member_cards_track_space_pause
  before insert or update on public.member_cards
  for each row execute function public.member_cards_track_space_pause();

commit;
