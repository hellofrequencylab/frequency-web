#!/usr/bin/env python3
"""Membership Card on real PostgreSQL 17: a Space's own on/off switch for its team cards (LIVE-1297)
under the drafted card triggers.
Run: PGFIX_DIR=<path-b>/bin python3 test/local-db/card_team_switch.py

Part one loads the four card proposals already on the branch (060000 replacement, 060100 switch back
on, 130000 and 130100 the cap) and runs the switch as the app sent it before round 5. It shows what
held (the cap of five, alone and from two owners at once; a replaced card; another Space's card) and
the one thing that did not: a card revoked under Counter scanners ("It stops working for good") came
back on through the switch. Part two loads the drafted 20270402060200 and runs the switch as the app
sends it now.

SIMULATION, not a physical check: no CyberUnicorn, NFC chip, reader or phone is involved. Two Space
owners, a second Space and a staff console are SIMULATED as independent database clients. Statements
marked "mirror" repeat the SQL shape the app's service-role queries send (lib/member-cards/store.ts,
lib/devices/store.ts). The gate that decides WHO may press the switch (loyaltyOwnerGate) is app code
and is proven with a mocked session in lib/member-cards/store.test.ts, not here."""
import os, re, sys, threading
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
MEMBER, OTHER, THIRD = uid(1), uid(2), uid(3)     # Local Member and two more invented team members
STUDIO, STUDIO2 = uid(11), uid(12)                # Sample Studio, a second Space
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
SCHEMA = ['qr_codes_dynamic_links', 'scanner_devices', 'badge_requests', 'member_card_faces',
          'member_card_replacement', 'member_card_space_switch_on', 'device_caps', 'member_card_cap_on_switch_on']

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

def mint_sql(profile, space, face=True):
    """Mirror of the card insert in issueCardFromConsole: a Space card carries the Space twice."""
    fs = f"'{space}'" if face else 'null'
    return f"insert into member_cards (profile_id, space_id, face_space_id, token_hash) values ('{profile}', '{space}', {fs}, '{tok()}') returning id"

# Mirrors of switchSpaceCard as it was before round 5: one statement each way, no mark.
old_off = lambda card, space: f"update member_cards set active = false, revoked_at = now() where id = '{card}' and face_space_id = '{space}' returning id"
old_on = lambda card, space: f"update member_cards set active = true, revoked_at = null where id = '{card}' and face_space_id = '{space}' returning id"
# Mirrors of switchSpaceCard now: off names the Space's mark and only takes a live card; on needs the mark.
new_off = lambda card, space: (f"update member_cards set active = false, revoked_at = now(), paused_by_space_at = now() "
                               f"where id = '{card}' and face_space_id = '{space}' and active = true returning id")
new_on = lambda card, space: (f"update member_cards set active = true, revoked_at = null "
                              f"where id = '{card}' and face_space_id = '{space}' and active = false and paused_by_space_at is not null returning id")
# Mirror of revokeMemberCard (lib/devices/store.ts): Revoke under Counter scanners.
revoke = lambda card, space: f"update member_cards set active = false, revoked_at = clock_timestamp() where id = '{card}' and space_id = '{space}' returning id"

cap_refused = lambda r: isinstance(r, str) and r.startswith('ERR 23514') and 'member_card_cap' in r
went = lambda r: r is not None and not str(r).startswith('ERR')

FIX = Path(ROOT, 'supabase/migrations/20270402060200_member_card_space_pause.sql')
CAP = int(re.search(r'cardsPerMember:\s*(\d+)', Path(ROOT, 'lib/devices/store.ts').read_text()).group(1))

with pgfix.database() as db:
    a, o1, o2 = db.client(), db.client(), db.client()   # a staff console and two owners of one Space (simulated)
    a.q(STUBS)
    for suffix in SCHEMA:
        db.migration(a, suffix, ROOT)
    a.q(f"""insert into profiles values ('{MEMBER}', 'local-member', 'Local Member'), ('{OTHER}', 'second-member', 'Second Member'),
              ('{THIRD}', 'third-member', 'Third Member');
            insert into spaces values ('{STUDIO}', 'sample-studio', 'Sample Studio'), ('{STUDIO2}', 'second-studio', 'Second Studio');""")

    live = lambda profile, space=STUDIO: int(a.q(f"select count(*) from member_cards where profile_id = '{profile}' and active and space_id = '{space}'"))
    state = lambda card: a.rows(f"select active, to_jsonb(m) ->> 'paused_by_space_at' is not null from member_cards m where id = '{card}'")[0]
    def fresh(profile, n, space=STUDIO):
        a.q(f"delete from member_cards where profile_id = '{profile}'")
        return [a.q(mint_sql(profile, space)) for _ in range(n)]

    # ── PART ONE: the switch as it was, under the four proposals already on the branch ──────────────
    ok('the app and the test agree on the cap', CAP == 5, CAP)
    team = fresh(MEMBER, CAP)
    ok('off, then on, below the cap: the card comes back', o1.q(old_off(team[0], STUDIO)) == team[0] and o1.q(old_on(team[0], STUDIO)) == team[0] and live(MEMBER) == CAP)
    o1.q(old_off(team[0], STUDIO)); a.q(mint_sql(MEMBER, STUDIO))
    r = attempt(o1, old_on(team[0], STUDIO))
    ok('at the cap the Space\'s switch-on is refused with the reason the app reads as "cap", and the card stays off',
       cap_refused(r) and live(MEMBER) == CAP and state(team[0])[0] == 'f', r)
    ok('a second owner pressing the same switch is refused the same way', cap_refused(attempt(o2, old_on(team[0], STUDIO))) and live(MEMBER) == CAP)

    for round_ in range(8):
        team = fresh(OTHER, CAP)
        o1.q(old_off(team[0], STUDIO)); o1.q(old_off(team[1], STUDIO)); a.q(mint_sql(OTHER, STUDIO))   # CAP - 1 live, two off
        r = race([o1, o2], [old_on(team[0], STUDIO), old_on(team[1], STUDIO)])
        if not (sum(cap_refused(x) for x in r) == 1 and sum(went(x) for x in r) == 1 and live(OTHER) == CAP):
            raise AssertionError(f'round {round_}: {r} live={live(OTHER)}')
    ok('two owners switching two off cards on for the last place: one comes on, one is refused, five live, every round of 8', True)

    for round_ in range(8):
        team = fresh(OTHER, CAP)
        o1.q(old_off(team[0], STUDIO))
        r = race([o1, a], [old_on(team[0], STUDIO), mint_sql(OTHER, STUDIO)])
        if not (sum(cap_refused(x) for x in r) == 1 and live(OTHER) == CAP):
            raise AssertionError(f'round {round_}: {r} live={live(OTHER)}')
    ok('a switch-on racing a staff write of a new team card for the last place: exactly one wins, every round of 8', True)

    team = fresh(MEMBER, 2)
    a.q(f"update member_cards set uid_hash = '{tok()}' where id = '{team[1]}'")
    ok('staff replace a lost team card', a.q(f"select public.replace_member_card('{team[0]}', '{team[1]}')") == 'ok')
    r = attempt(o1, old_on(team[0], STUDIO))
    ok('a replaced team card is refused by the database, and not as a cap', r.startswith('ERR 23514') and 'member_cards_replaced_stays_off' in r and state(team[0])[0] == 'f', r)

    theirs = a.q(mint_sql(THIRD, STUDIO2)); a.q(old_off(theirs, STUDIO2))
    ok('another Space\'s card id changes nothing', o1.q(old_on(theirs, STUDIO)) is None and state(theirs)[0] == 'f')
    plain = a.q(mint_sql(THIRD, STUDIO, face=False)); a.q(revoke(plain, STUDIO))
    ok('a card a counter scanner issued (not a team card) is never the switch\'s to bring back', o1.q(old_on(plain, STUDIO)) is None and state(plain)[0] == 'f')

    team = fresh(MEMBER, 1)
    a.q(revoke(team[0], STUDIO))
    ok('THE GAP, before the fix: a team card revoked under Counter scanners comes back on through the Space\'s switch',
       o1.q(old_on(team[0], STUDIO)) == team[0] and state(team[0])[0] == 't')

    # ── PART TWO: the drafted fix ──────────────────────────────────────────────────────────────────
    ok('the drafted fix exists', FIX.exists(), str(FIX))
    before = fresh(MEMBER, 3)
    a.q(old_off(before[0], STUDIO))                                   # switched off before the migration
    a.q(f"update member_cards set uid_hash = '{tok()}' where id = '{before[2]}'")
    a.q(f"select public.replace_member_card('{before[1]}', '{before[2]}')")   # replaced before the migration
    db.migration(a, 'member_card_space_pause', ROOT)
    ok('a team card that was off before the migration keeps what its Space could do: it is marked as paused', state(before[0]) == ('f', 't'))
    ok('a replaced card is not marked', state(before[1]) == ('f', 'f'))
    a.q(revoke(before[0], STUDIO))
    ok('a revoke after the migration wipes the mark', state(before[0]) == ('f', 'f'))
    db.migration(a, 'member_card_space_pause', ROOT)
    ok('the migration can run twice, and the second run marks nothing: the revoked card stays revoked', state(before[0]) == ('f', 'f')
       and a.q("select count(*) from pg_trigger where tgname = 'member_cards_track_space_pause' and not tgisinternal") == '1')

    team = fresh(MEMBER, 2)
    ok('a new card starts with no mark, whatever the insert says', a.q(
        f"insert into member_cards (profile_id, space_id, face_space_id, token_hash, active, paused_by_space_at) values ('{MEMBER}', '{STUDIO}', '{STUDIO}', '{tok()}', false, now()) returning paused_by_space_at") is None)
    ok('the Space switches a team card off: it is off and carries the Space\'s mark', o1.q(new_off(team[0], STUDIO)) == team[0] and state(team[0]) == ('f', 't'))
    ok('pressing off again changes nothing and the app reads the card as already off', o2.q(new_off(team[0], STUDIO)) is None and state(team[0]) == ('f', 't'))
    ok('the Space switches it back on: it is on and the mark is gone', o1.q(new_on(team[0], STUDIO)) == team[0] and state(team[0]) == ('t', 'f'))
    ok('pressing on again matches nothing (the app reads the card as already on) and it stays on', o2.q(new_on(team[0], STUDIO)) is None and state(team[0]) == ('t', 'f'))

    a.q(revoke(team[1], STUDIO))
    ok('a card revoked under Counter scanners carries no mark', state(team[1]) == ('f', 'f'))
    ok('THE GAP CLOSED: the Space\'s switch does not bring a revoked team card back', o1.q(new_on(team[1], STUDIO)) is None and state(team[1]) == ('f', 'f'))
    ok('pressing off on a revoked card does not turn the revoke into a pause', o1.q(new_off(team[1], STUDIO)) is None and state(team[1]) == ('f', 'f'))
    a.q(f"update member_cards set paused_by_space_at = now() where id = '{team[1]}'")
    ok('and no writer can add the mark to a card that is already off', state(team[1]) == ('f', 'f') and o1.q(new_on(team[1], STUDIO)) is None)
    a.q(f"update member_cards set revoked_at = now(), paused_by_space_at = now() where id = '{team[1]}'")
    ok('not even one that writes the mark and a new switch-off time together', state(team[1]) == ('f', 'f'))

    o1.q(new_off(team[0], STUDIO)); a.q(revoke(team[0], STUDIO))
    ok('a revoke after the Space\'s own pause is a revoke: the card no longer comes back', state(team[0]) == ('f', 'f') and o1.q(new_on(team[0], STUDIO)) is None)

    team = fresh(MEMBER, 2)
    o1.q(new_off(team[0], STUDIO))
    a.q(f"update member_cards set uid_hash = '{tok()}' where id = '{team[0]}'")
    ok('an update that is not a switch (locking the chip) leaves a paused card paused', state(team[0]) == ('f', 't'))
    a.q(f"update member_cards set uid_hash = '{tok()}' where id = '{team[1]}'")
    ok('a paused card can still be replaced', a.q(f"select public.replace_member_card('{team[0]}', '{team[1]}')") == 'ok')
    ok('and a replaced card loses the mark and never comes back', state(team[0]) == ('f', 'f') and o1.q(new_on(team[0], STUDIO)) is None)

    plain = a.q(mint_sql(THIRD, STUDIO, face=False))
    a.q(f"update member_cards set active = false, revoked_at = now(), paused_by_space_at = now() where id = '{plain}'")
    ok('a card that is not a team card never carries the Space\'s mark', state(plain) == ('f', 'f'))
    theirs = a.q(mint_sql(THIRD, STUDIO2)); a.q(new_off(theirs, STUDIO2))
    ok('a second Space cannot switch the first Space\'s paused card on, or off', o1.q(new_on(theirs, STUDIO)) is None and state(theirs) == ('f', 't'))
    ok('its own Space can', a.q(new_on(theirs, STUDIO2)) == theirs)

    # The cap and the race, with the switch as the app sends it now.
    team = fresh(MEMBER, CAP)
    o1.q(new_off(team[0], STUDIO)); a.q(mint_sql(MEMBER, STUDIO))
    r = attempt(o1, new_on(team[0], STUDIO))
    ok('at the cap the paused card is refused as a cap, stays off and keeps its mark for later', cap_refused(r) and live(MEMBER) == CAP and state(team[0]) == ('f', 't'), r)
    o1.q(new_off(team[1], STUDIO))
    ok('after another card is switched off, it comes back', o1.q(new_on(team[0], STUDIO)) == team[0] and live(MEMBER) == CAP)
    for round_ in range(8):
        team = fresh(OTHER, CAP)
        o1.q(new_off(team[0], STUDIO)); o1.q(new_off(team[1], STUDIO)); a.q(mint_sql(OTHER, STUDIO))
        r = race([o1, o2], [new_on(team[0], STUDIO), new_on(team[1], STUDIO)])
        if not (sum(cap_refused(x) for x in r) == 1 and sum(went(x) for x in r) == 1 and live(OTHER) == CAP):
            raise AssertionError(f'round {round_}: {r} live={live(OTHER)}')
    ok('two owners, two paused cards, one place left: one comes on, one is refused, five live, every round of 8', True)
    for round_ in range(6):
        team = fresh(OTHER, CAP)
        o1.q(new_off(team[0], STUDIO))
        r = race([o1, o2], [new_on(team[0], STUDIO), new_on(team[0], STUDIO)])
        if not (sorted(str(x) for x in r) == sorted([team[0], 'None']) and live(OTHER) == CAP):
            raise AssertionError(f'round {round_}: {r} live={live(OTHER)}')
    ok('the same paused card pressed by two owners at once: it comes on once, five live, every round of 6', True)

    # A revoke and a switch-on at the same moment: the revoke always wins in the end.
    for round_ in range(10):
        team = fresh(THIRD, 1)
        o1.q(new_off(team[0], STUDIO))
        race([o1, o2], [new_on(team[0], STUDIO), revoke(team[0], STUDIO)])
        if state(team[0]) != ('f', 'f'):
            raise AssertionError(f'round {round_}: {state(team[0])}')
        if o1.q(new_on(team[0], STUDIO)) is not None:
            raise AssertionError(f'round {round_}: a revoked card came back')
    ok('a revoke racing the Space\'s switch-on: the card ends off, revoked and unable to come back, every round of 10', True)

    # The holder's half (20270402060100) is untouched by the new trigger.
    issued = a.q(mint_sql(THIRD, STUDIO, face=False))
    a.q(f"update member_cards set active = false, revoked_at = now(), paused_by_holder_at = now() where id = '{issued}' and profile_id = '{THIRD}' and face_space_id is null and active = true")
    ok('a card its holder switched off still comes back through the Space team\'s own door',
       a.q(f"select public.space_switch_member_card_on('{issued}', '{STUDIO}', '{MEMBER}')") == 'ok' and state(issued) == ('t', 'f'))

print(f'{passed} checks passed on real PostgreSQL (simulated owners and console, no hardware)')
