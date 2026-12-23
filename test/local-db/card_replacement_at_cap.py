#!/usr/bin/env python3
"""Membership Card and Device Studio together on real PostgreSQL 17: replacing a lost card for a member
who already holds the most cards allowed.
Run: PGFIX_DIR=<path-b>/bin python3 test/local-db/card_replacement_at_cap.py

Four proposals meet on member_cards: 20270402060000 (replace_member_card, one live card per slot),
20270402060100 (a Space switches a holder-paused card back on), 20270402130000 (the cap trigger on
insert) and 20270402130100 (the cap when a card is switched back on). This one loads all four and asks
whether a replacement can be refused by the cap.

SIMULATION, not a physical check: no NFC chip, reader or phone is involved. Staff consoles and the
member's phone are SIMULATED as independent database clients. The statements marked "mirror" repeat
the SQL shape the app's service-role queries send (lib/devices/store.ts, lib/member-cards/store.ts);
the replacement and the cap are the real function and trigger from the drafted migrations."""
import os, re, sys, threading
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
MEMBER, OTHER, THIRD = uid(1), uid(2), uid(3)     # Local Member and two more invented members
STUDIO = uid(11)                                  # Sample Studio
_n = [0]
def tok():
    """A fresh 64-character stand-in for a sha256 hex."""
    _n[0] += 1
    return f'{_n[0]:064x}'

passed = 0
def ok(name, cond, got=None):
    global passed
    if not cond: raise AssertionError(f'{name}: {got}')
    passed += 1; print('ok ', name)

STUBS = """
create table public.profiles (id uuid primary key, handle text, display_name text);
create table public.spaces (id uuid primary key, slug text, name text);
create table public.nodes (id uuid primary key default gen_random_uuid());
create table public.partners (id uuid primary key default gen_random_uuid());
create table public.network_contacts (id uuid primary key default gen_random_uuid(), source text not null default 'manual');
create function public.set_updated_at() returns trigger language plpgsql as
  $f$ begin new.updated_at = clock_timestamp(); return new; end $f$;
"""
SCHEMA = ['qr_codes_dynamic_links', 'scanner_devices', 'badge_requests', 'member_card_faces']

def attempt(c, sql):
    """Run one statement; return its first cell, or 'ERR <SQLSTATE> <message>'."""
    try: return c.q(sql)
    except AssertionError as e:
        state, _, msg = str(e).partition(':')
        return f'ERR {state} {msg.strip()}'

def race(clients, sqls):
    """Run one statement per client at the same moment."""
    out = [None] * len(clients); gate = threading.Barrier(len(clients))
    def run(i):
        gate.wait(); out[i] = attempt(clients[i], sqls[i])
    ts = [threading.Thread(target=run, args=(i,)) for i in range(len(clients))]
    [t.start() for t in ts]; [t.join() for t in ts]
    return out

def write_sql(profile, space=None):
    """Mirror of issueCardFromConsole's insert followed by bindConsoleCard: a written, chip-locked card."""
    sp = f"'{space}'" if space else 'null'
    return (f"insert into member_cards (profile_id, space_id, face_space_id, card_number, token_hash, uid_hash) "
            f"values ('{profile}', {sp}, {sp}, public.next_member_card_number(), '{tok()}', '{tok()}') returning id")

cap_refused = lambda r: isinstance(r, str) and r.startswith('ERR 23514') and 'member_card_cap' in r
CAP = int(re.search(r'cardsPerMember:\s*(\d+)', Path(ROOT, 'lib/devices/store.ts').read_text()).group(1))

with pgfix.database() as db:
    a, b, m = db.client(), db.client(), db.client()   # two staff consoles and the member's phone (simulated)
    a.q(STUBS)
    for suffix in SCHEMA:
        db.migration(a, suffix, ROOT)
    for _ in range(2):                                # every card proposal, in file order, twice
        for suffix in ('member_card_replacement', 'member_card_space_switch_on', 'device_caps', 'member_card_cap_on_switch_on'):
            db.migration(a, suffix, ROOT)
    a.q(f"""insert into profiles values ('{MEMBER}', 'local-member', 'Local Member'), ('{OTHER}', 'second-member', 'Second Member'),
              ('{THIRD}', 'third-member', 'Third Member');
            insert into spaces values ('{STUDIO}', 'sample-studio', 'Sample Studio');""")

    def live(profile, space=None):
        scope = f"space_id = '{space}'" if space else 'space_id is null'
        return int(a.q(f"select count(*) from member_cards where profile_id = '{profile}' and active and {scope}"))
    rep = lambda c, o, n: attempt(c, f"select public.replace_member_card('{o}', '{n}')")
    off_sql = lambda card, profile: (f"update member_cards set active = false, revoked_at = now() "
                                     f"where id = '{card}' and profile_id = '{profile}' and face_space_id is null returning id")   # mirror of setMyCardActive(false)
    on_sql = lambda card, profile: (f"update member_cards set active = true, revoked_at = null "
                                    f"where id = '{card}' and profile_id = '{profile}' and face_space_id is null and space_id is null returning id")   # mirror of setMyCardActive(true)

    # ── The documented order: the member switches the lost card off, staff write a new one, then replace
    cards = [a.q(write_sql(MEMBER)) for _ in range(CAP)]
    lost = cards[0]
    ok('the member holds the most cards allowed', live(MEMBER) == CAP)
    ok('the member switches the lost card off', m.q(off_sql(lost, MEMBER)) == lost and live(MEMBER) == CAP - 1)
    new = attempt(a, write_sql(MEMBER))
    ok('staff write the new card: the cap lets it in', not str(new).startswith('ERR') and live(MEMBER) == CAP, new)
    ok('the replacement is not refused by the cap', rep(a, lost, new) == 'ok')
    ok('after it the member holds exactly the cap, and the new card has the lost one\'s slot', live(MEMBER) == CAP
       and a.q(f"select (select slot_id from member_cards where id = '{new}') = (select slot_id from member_cards where id = '{lost}')") == 't')
    ok('pressing it again, from the other console, answers ok and changes nothing', rep(b, lost, new) == 'ok' and live(MEMBER) == CAP)
    ok('the replaced card cannot be switched back on, so the member cannot pass the cap that way',
       attempt(m, on_sql(lost, MEMBER)).startswith('ERR 23514') and live(MEMBER) == CAP)
    ok('at the cap again, one more card is refused', cap_refused(attempt(a, write_sql(MEMBER))))

    # ── The lost card left on: the cap answers at the write, never at the replacement ──────────────
    cards = [a.q(write_sql(OTHER)) for _ in range(CAP)]
    r = attempt(a, write_sql(OTHER))
    ok('with the lost card still on, the new card is refused at the write with the reason the app reads as "Pause or revoke one first"',
       cap_refused(r) and live(OTHER) == CAP, r)
    ok('and the retry is refused the same way and adds nothing', cap_refused(attempt(b, write_sql(OTHER))) and live(OTHER) == CAP)
    ok('a replacement between two cards already held is never refused by the cap, even at it', rep(a, cards[0], cards[1]) == 'ok'
       and live(OTHER) == CAP - 1)
    ok('the replacement inserted no row', a.q(f"select count(*) from member_cards where profile_id = '{OTHER}'") == str(CAP))

    # ── A replacement and a write for the same member at the same moment ───────────────────────────
    for round_ in range(6):
        a.q(f"delete from member_cards where profile_id = '{THIRD}'")
        cards = [a.q(write_sql(THIRD)) for _ in range(CAP)]
        r = race([a, b], [f"select public.replace_member_card('{cards[0]}', '{cards[1]}')", write_sql(THIRD)])
        # Either order is fine: the write lands if the lost card went off first, or is refused if not.
        if not (r[0] == 'ok' and (cap_refused(r[1]) or not str(r[1]).startswith('ERR')) and live(THIRD) <= CAP):
            raise AssertionError(f'round {round_}: {r} live={live(THIRD)}')
    ok('a replacement racing a write: the replacement always goes through and the member never passes the cap, every round of 6', True)

    # ── A Space card: the same answers inside one Space ────────────────────────────────────────────
    cards = [a.q(write_sql(MEMBER, STUDIO)) for _ in range(CAP)]
    a.q(f"update member_cards set active = false, revoked_at = now() where id = '{cards[0]}' and face_space_id = '{STUDIO}'")   # mirror of setSpaceCardActive(false)
    new = attempt(a, write_sql(MEMBER, STUDIO))
    ok('a Space card is replaced at that Space\'s cap', not str(new).startswith('ERR') and rep(a, cards[0], new) == 'ok' and live(MEMBER, STUDIO) == CAP, new)
    ok('and the member\'s Frequency-wide cards are untouched', live(MEMBER) == CAP)

    # ── Was a known gap, closed by 20270402130100: switching a card back on is counted ──────────────
    # The cap trigger ran on insert only, so a member could switch a card off, have staff write another,
    # and switch the first back on, ending one past the cap. The trigger now also runs when a card goes
    # from off to on (test/local-db/device_card_cap_switch_on.py holds the races).
    a.q(f"delete from member_cards where profile_id = '{THIRD}'")
    cards = [a.q(write_sql(THIRD)) for _ in range(CAP)]
    m.q(off_sql(cards[0], THIRD)); a.q(write_sql(THIRD))
    ok('a paused card that was never replaced is refused back on at the cap', cap_refused(attempt(m, on_sql(cards[0], THIRD)))
       and live(THIRD) == CAP)
    ok('at the cap a new card is still refused', cap_refused(attempt(a, write_sql(THIRD))))
    m.q(off_sql(cards[1], THIRD))
    ok('with another card switched off, the paused one comes back', m.q(on_sql(cards[0], THIRD)) == cards[0] and live(THIRD) == CAP)

print(f'{passed} checks passed on real PostgreSQL (simulated consoles and phone, no hardware)')
