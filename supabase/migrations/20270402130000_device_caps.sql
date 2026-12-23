-- MEMBER CARDS AND COUNTER SCANNERS: the two caps, held by the database (Path B, Device Studio). PROPOSAL: drafted
-- and tested on a disposable local database only (test/local-db/device_card_cap.py). See
-- docs/LOYALTY.md "Counter scanners" and "Member cards".
--
-- A member holds at most 5 live cards in one scope: the Frequency-wide ones together (space_id null),
-- or one Space's (SCANNER_LIMITS.cardsPerMember in lib/devices/store.ts; the two numbers must match,
-- and the local database test reads both and fails when they differ). Until now only the app held it:
-- issueCardFromConsole and issueCardForHandle counted the live cards, then inserted. Two staff consoles,
-- or two counter scanners, writing for the same member at the same moment both counted 4 and both
-- inserted, leaving 6.
--
-- This migration makes the insert itself hold the cap. A trigger takes a transaction lock keyed on the
-- member and the scope, counts the live cards, and refuses the insert past the cap with SQLSTATE 23514
-- and the message 'member_card_cap', which lib/devices/store.ts reads as "too many cards". The lock
-- makes two inserts for the same member and scope take turns; cards for other members, or the same
-- member in another scope, do not wait on each other.
--
-- Only a new live card is checked. Existing rows are untouched, a member already over the cap keeps
-- every card, and switching a card off and on is not changed here. No money moves.
--
-- A Space runs at most 10 live counter scanners (SCANNER_LIMITS.devicesPerSpace, the same file and the
-- same parity check). registerScannerDevice and registerScannerFromConsole count, then insert, in the
-- same way, so the same kind of trigger holds it: a lock keyed on the Space, a count of its live
-- scanners, and SQLSTATE 23514 'scanner_device_cap' past the cap, which the app reads as its "limit".
--
-- Additive and idempotent. ROLLBACK:
--   drop trigger if exists member_cards_hold_cap on public.member_cards;
--   drop function if exists public.member_cards_hold_cap();
--   drop trigger if exists scanner_devices_hold_cap on public.scanner_devices;
--   drop function if exists public.scanner_devices_hold_cap();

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
  perform pg_advisory_xact_lock(
    hashtextextended('member_cards_cap:' || new.profile_id::text || ':' || coalesce(new.space_id::text, 'frequency-wide'), 0)
  );
  select count(*) into live
    from public.member_cards
   where profile_id = new.profile_id
     and active
     and space_id is not distinct from new.space_id;
  if live >= 5 then
    raise exception 'member_card_cap' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function public.member_cards_hold_cap() from public, anon, authenticated;
comment on function public.member_cards_hold_cap() is 'Device Studio: refuses a new live member card past 5 in one scope (a member''s Frequency-wide cards, or one Space''s), under a per-member, per-scope transaction lock so two writers cannot both pass. Mirrors SCANNER_LIMITS.cardsPerMember in lib/devices/store.ts.';

drop trigger if exists member_cards_hold_cap on public.member_cards;
create trigger member_cards_hold_cap
  before insert on public.member_cards
  for each row execute function public.member_cards_hold_cap();

create or replace function public.scanner_devices_hold_cap()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  live integer;
begin
  if not new.active then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('scanner_devices_cap:' || new.space_id::text, 0));
  select count(*) into live
    from public.scanner_devices
   where space_id = new.space_id
     and active;
  if live >= 10 then
    raise exception 'scanner_device_cap' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function public.scanner_devices_hold_cap() from public, anon, authenticated;
comment on function public.scanner_devices_hold_cap() is 'Device Studio: refuses a new live counter scanner past 10 for one Space, under a per-Space transaction lock so two registrations cannot both pass. Mirrors SCANNER_LIMITS.devicesPerSpace in lib/devices/store.ts.';

drop trigger if exists scanner_devices_hold_cap on public.scanner_devices;
create trigger scanner_devices_hold_cap
  before insert on public.scanner_devices
  for each row execute function public.scanner_devices_hold_cap();

commit;
