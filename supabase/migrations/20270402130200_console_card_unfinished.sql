-- STAFF CONSOLE: one unfinished card per staffer, member and scope (Path B, Device Studio). PROPOSAL:
-- drafted and tested on a disposable local database only (test/local-db/device_console_unfinished.py).
-- See docs/LOYALTY.md "The CyberUnicorn console".
--
-- The console makes a card row, writes its link to a chip, then locks the chip to the row. The link is
-- returned once and only its hash is stored, so a console page that reloads between the first step and
-- the last could not finish that card: the staffer typed the handle again and the member ended with two
-- live cards, one of them an unlocked row nobody could find again.
--
-- This migration adds who started a console card, and lets one staffer hold at most ONE unfinished
-- console card per member and scope:
--   • member_cards.console_minted_by: the staff profile whose console made the row. Null on every
--     existing row and on cards a counter scanner issues. It is a plain id, not a secret, and no link
--     or token is stored anywhere new. It has no foreign key on purpose: member_cards already points
--     at profiles through profile_id, and a second foreign key to the same table would make the app's
--     existing "card with its member" reads ambiguous.
--   • member_cards_one_unfinished_console_idx: a partial unique index over the unfinished rows only
--     (live, no chip locked, never tapped, made at a console by a known staffer). A second console
--     that starts the same card at the same moment is refused with 23505, so the app can offer the
--     first one to finish or abandon. A card leaves the index when its chip is locked, when it is
--     first tapped, or when it is switched off, so finished cards are never limited by it.
--
-- Existing rows are untouched (their console_minted_by is null, so none is in the index and building
-- it cannot fail). No money moves. The per-member cap of 5 is still the trigger from 20270402130000
-- and 20270402130100.
--
-- Additive and idempotent. Needs 20270346014500 (member_cards).
-- ROLLBACK:
--   drop index if exists public.member_cards_one_unfinished_console_idx;
--   alter table public.member_cards drop column if exists console_minted_by;

begin;

alter table public.member_cards add column if not exists console_minted_by uuid;

comment on column public.member_cards.console_minted_by is
  'The staff profile whose CyberUnicorn console made this card. Null for scanner-issued and older cards. Lets that staffer finish or abandon the card after a reload. Not a secret; no foreign key (see migration 20270402130200).';

create unique index if not exists member_cards_one_unfinished_console_idx
  on public.member_cards (console_minted_by, profile_id, coalesce(space_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where console_minted_by is not null
    and active
    and uid_hash is null
    and last_used_at is null
    and issued_by is null;

commit;
