#!/usr/bin/env python3
"""Device Studio on real PostgreSQL 17: the member card cap when a card is switched back ON.
Run: PGFIX_DIR=<path-b>/bin python3 test/local-db/device_card_cap_switch_on.py

Migration 20270402130000 holds the cap on a new card only. This script first shows the gap that left
(a member reaches one card past the cap by switching a paused card back on, alone or from two clients
at the same moment), then loads the drafted 20270402130100 and shows the same moves refused.

SIMULATION, not a physical check: no CyberUnicorn, NFC chip, reader or phone is involved. A staff
console and the member's two phones are SIMULATED as independent database clients. The statements
marked "mirror" repeat the SQL shape the app's service-role queries send (lib/devices/store.ts,
lib/member-cards/store.ts); the cap is the real trigger from the drafted migrations."""
import os, re, sys, threading, time
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
MEMBER, OTHER, THIRD, FOURTH = uid(1), uid(2), uid(3), uid(4)   # Local Member and three more invented members
STUDIO, STUDIO2 = uid(11), uid(12)                              # Sample Studio, a second Space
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
SCHEMA = ['qr_codes_dynamic_links', 'scanner_devices', 'badge_requests', 'member_card_faces', 'member_card_replacement', 'device_caps']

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

def mint_sql(profile, space=None, face=False):
    """Mirror of the card insert in issueCardFromConsole (face: a Space's team card) and issueCardForHandle."""
    sp = f"'{space}'" if space else 'null'
    fs = sp if face else 'null'
    return f"insert into member_cards (profile_id, space_id, face_space_id, token_hash) values ('{profile}', {sp}, {fs}, '{tok()}') returning id"

# Mirrors of setMyCardActive (lib/member-cards/store.ts): the member's own switch, off and on.
off_sql = lambda card, profile: (f"update member_cards set active = false, revoked_at = now() "
                                 f"where id = '{card}' and profile_id = '{profile}' and face_space_id is null returning id")
on_sql = lambda card, profile: (f"update member_cards set active = true, revoked_at = null "
                                f"where id = '{card}' and profile_id = '{profile}' and face_space_id is null and space_id is null returning id")
# Mirror of setSpaceCardActive(true): a Space switches one of its own team cards on.
space_on_sql = lambda card, space: f"update member_cards set active = true, revoked_at = null where id = '{card}' and face_space_id = '{space}' returning id"

refused = lambda r: isinstance(r, str) and r.startswith('ERR 23514') and 'member_card_cap' in r
went = lambda r: r is not None and not str(r).startswith('ERR')

FIX = Path(ROOT, 'supabase/migrations/20270402130100_member_card_cap_on_switch_on.sql')
app_cap = int(re.search(r'cardsPerMember:\s*(\d+)', Path(ROOT, 'lib/devices/store.ts').read_text()).group(1))
CAP = app_cap

with pgfix.database() as db:
    a, m1, m2 = db.client(), db.client(), db.client()   # a staff console and the member on two phones (simulated)
    a.q(STUBS)
    for suffix in SCHEMA:
        db.migration(a, suffix, ROOT)
    a.q(f"""insert into profiles values ('{MEMBER}', 'local-member', 'Local Member'), ('{OTHER}', 'second-member', 'Second Member'),
              ('{THIRD}', 'third-member', 'Third Member'), ('{FOURTH}', 'fourth-member', 'Fourth Member');
            insert into spaces values ('{STUDIO}', 'sample-studio', 'Sample Studio'), ('{STUDIO2}', 'second-studio', 'Second Studio');""")

    def live(profile, space=None):
        scope = f"space_id = '{space}'" if space else 'space_id is null'
        return int(a.q(f"select count(*) from member_cards where profile_id = '{profile}' and active and {scope}"))
    def fresh(profile, n, space=None, face=False):
        a.q(f"delete from member_cards where profile_id = '{profile}'")
        return [a.q(mint_sql(profile, space, face)) for _ in range(n)]

    # ── THE GAP, with 20270402130000 alone ─────────────────────────────────────────────────────────
    cards = fresh(OTHER, CAP)
    m1.q(off_sql(cards[0], OTHER)); a.q(mint_sql(OTHER))
    ok('BEFORE the fix: pause one card, have staff write another, switch the first back on, and the member holds one past the cap',
       m1.q(on_sql(cards[0], OTHER)) == cards[0] and live(OTHER) == CAP + 1, live(OTHER))

    over = 0
    for round_ in range(6):
        cards = fresh(OTHER, CAP)
        m1.q(off_sql(cards[0], OTHER)); m1.q(off_sql(cards[1], OTHER)); a.q(mint_sql(OTHER))   # CAP - 1 live, two paused
        r = race([m1, m2], [on_sql(cards[0], OTHER), on_sql(cards[1], OTHER)])
        over += r == [cards[0], cards[1]] and live(OTHER) == CAP + 1
    ok('BEFORE the fix: two phones switching two paused cards on at the same moment, one place left, both go through, every round of 6',
       over == 6, over)

    # ── The fix ────────────────────────────────────────────────────────────────────────────────────
    ok('the drafted fix exists', FIX.exists(), str(FIX))
    sql_caps = set(re.findall(r'if live >= (\d+) then', FIX.read_text()))
    ok('the fix holds the same cap as the app', sql_caps == {str(CAP)}, (sql_caps, CAP))
    db.migration(a, 'member_card_cap_on_switch_on', ROOT)
    db.migration(a, 'member_card_cap_on_switch_on', ROOT)
    ok('the drafted fix can run twice', a.q("select count(*) from pg_trigger where tgname like 'member_cards_hold_cap%' and not tgisinternal") == '2')
    ok('a member already over the cap keeps every card', live(OTHER) == CAP + 1)

    # One client: below, at and past the cap.
    cards = fresh(MEMBER, CAP)
    m1.q(off_sql(cards[0], MEMBER))
    ok('below the cap a paused card switches back on', m1.q(on_sql(cards[0], MEMBER)) == cards[0] and live(MEMBER) == CAP)
    ok('switching a card on that is already on changes nothing and is not refused', m1.q(on_sql(cards[0], MEMBER)) == cards[0] and live(MEMBER) == CAP)
    m1.q(off_sql(cards[0], MEMBER)); a.q(mint_sql(MEMBER))
    r = attempt(m1, on_sql(cards[0], MEMBER))
    ok('at the cap the paused card is refused with the reason the app reads', refused(r) and live(MEMBER) == CAP, r)
    ok('a retry from the other phone is refused the same way and changes nothing', refused(attempt(m2, on_sql(cards[0], MEMBER))) and live(MEMBER) == CAP
       and a.q(f"select active from member_cards where id = '{cards[0]}'") == 'f')
    m1.q(off_sql(cards[1], MEMBER))
    ok('after another card is switched off, the paused one comes back', m1.q(on_sql(cards[0], MEMBER)) == cards[0] and live(MEMBER) == CAP)
    ok('switching a card off is never refused, even over the cap', m1.q(off_sql(a.q(f"select id from member_cards where profile_id = '{OTHER}' and active limit 1"), OTHER)) is not None)

    # Two phones, two paused cards, one place left: repeated, because one lucky run proves little.
    for round_ in range(8):
        cards = fresh(THIRD, CAP)
        m1.q(off_sql(cards[0], THIRD)); m1.q(off_sql(cards[1], THIRD)); a.q(mint_sql(THIRD))
        r = race([m1, m2], [on_sql(cards[0], THIRD), on_sql(cards[1], THIRD)])
        if not (sum(refused(x) for x in r) == 1 and sum(went(x) for x in r) == 1 and live(THIRD) == CAP):
            raise AssertionError(f'round {round_}: {r} live={live(THIRD)}')
    ok('two phones racing two paused cards for the last place: one comes on, one is refused, every round of 8', True)

    # The same card pressed on two phones at once is one card.
    for round_ in range(6):
        cards = fresh(THIRD, CAP)
        m1.q(off_sql(cards[0], THIRD))
        r = race([m1, m2], [on_sql(cards[0], THIRD), on_sql(cards[0], THIRD)])
        if not (r == [cards[0], cards[0]] and live(THIRD) == CAP):
            raise AssertionError(f'round {round_}: {r} live={live(THIRD)}')
    ok('the same paused card pressed on two phones at once: both answers are success and the member holds exactly the cap, every round of 6', True)

    # A switch-on racing a staff write for the last place.
    for round_ in range(8):
        cards = fresh(THIRD, CAP)
        m1.q(off_sql(cards[0], THIRD))
        r = race([m1, a], [on_sql(cards[0], THIRD), mint_sql(THIRD)])
        if not (sum(refused(x) for x in r) == 1 and live(THIRD) == CAP):
            raise AssertionError(f'round {round_}: {r} live={live(THIRD)}')
    ok('a switch-on racing a staff write for the last place: exactly one wins, every round of 8', True)

    # The second waits for the first to finish, then decides.
    cards = fresh(THIRD, CAP)
    m1.q(off_sql(cards[0], THIRD)); m1.q(off_sql(cards[1], THIRD)); a.q(mint_sql(THIRD))
    m1.q('begin'); m1.q(on_sql(cards[0], THIRD))
    box = {}
    t = threading.Thread(target=lambda: box.setdefault('r', attempt(m2, on_sql(cards[1], THIRD)))); t.start()
    time.sleep(0.4)
    ok('while one switch-on is mid-write the other waits', t.is_alive())
    m1.q('rollback'); t.join()
    ok('when the first is abandoned the waiting one goes through', box['r'] == cards[1] and live(THIRD) == CAP, box)

    # Scope: a Space's cards are counted apart, and a Space's own switch is held too.
    team = fresh(FOURTH, CAP, STUDIO, face=True)
    a.q(f"update member_cards set active = false, revoked_at = now() where id = '{team[0]}' and face_space_id = '{STUDIO}'")   # mirror of setSpaceCardActive(false)
    a.q(mint_sql(FOURTH, STUDIO, face=True))
    ok('a Space switching one of its team cards back on at that Space\'s cap is refused the same way', refused(attempt(a, space_on_sql(team[0], STUDIO)))
       and live(FOURTH, STUDIO) == CAP)
    wide = [a.q(mint_sql(FOURTH)) for _ in range(CAP)]
    m1.q(off_sql(wide[0], FOURTH))
    ok('the member\'s Frequency-wide cards are counted apart from a Space\'s', m1.q(on_sql(wide[0], FOURTH)) == wide[0] and live(FOURTH) == CAP)
    other_space = a.q(mint_sql(FOURTH, STUDIO2, face=True))
    a.q(f"update member_cards set active = false where id = '{other_space}'")
    ok('and a second Space is not held by the first', a.q(space_on_sql(other_space, STUDIO2)) == other_space)

    # What the cap does not touch.
    ok('locking a card to its chip is not counted (no change to on or off)', a.q(
        f"update member_cards set uid_hash = '{tok()}' where id = '{wide[1]}' and uid_hash is null returning id") == wide[1])
    cards = fresh(MEMBER, CAP)
    ok('a replacement at the cap is still never refused', a.q(f"update member_cards set uid_hash = '{tok()}' where id = '{cards[1]}' returning id") == cards[1]
       and a.q(f"select public.replace_member_card('{cards[0]}', '{cards[1]}')") == 'ok' and live(MEMBER) == CAP - 1)
    ok('and the replaced card stays off whatever the cap says', attempt(m1, on_sql(cards[0], MEMBER)).startswith('ERR 23514') and live(MEMBER) == CAP - 1)

print(f'{passed} checks passed on real PostgreSQL (simulated console and phones, no hardware)')
