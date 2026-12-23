#!/usr/bin/env python3
"""Device Studio on real PostgreSQL 17: the member card cap, the scanner cap, the chip binding and a card
face's first save.
Run: PGFIX_DIR=<path-b>/bin python3 test/local-db/device_card_cap.py

SIMULATION, not a physical check: no CyberUnicorn, NFC chip or reader is involved. Staff consoles and
counter scanners are SIMULATED as independent database clients. The statements marked "mirror" repeat
the SQL shape the app's service-role queries send (lib/devices/store.ts, lib/member-cards/save-face-row.ts);
the cap itself is the real trigger from the drafted migration 20270402130000. Loads the repo's own
migration files over minimal stub tables."""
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

def live_sql(profile, space=None):
    """Mirror of the cap count in issueCardFromConsole / issueCardForHandle."""
    scope = f"space_id = '{space}'" if space else 'space_id is null'
    return f"select count(*) from member_cards where profile_id = '{profile}' and active and {scope}"

def mint_sql(profile, space=None):
    """Mirror of the card insert: issueCardFromConsole (space None or a Space) and issueCardForHandle."""
    sp = f"'{space}'" if space else 'null'
    return f"insert into member_cards (profile_id, space_id, token_hash) values ('{profile}', {sp}, '{tok()}') returning id"

CAP_REFUSED = 'ERR 23514'
refused = lambda r: isinstance(r, str) and r.startswith(CAP_REFUSED) and 'member_card_cap' in r

# The cap is written twice, in the app and in the trigger. They must be the same number.
app_cap = int(re.search(r'cardsPerMember:\s*(\d+)', Path(ROOT, 'lib/devices/store.ts').read_text()).group(1))
sql_cap = int(re.search(r'if live >= (\d+) then', Path(ROOT, 'supabase/migrations/20270402130000_device_caps.sql').read_text()).group(1))
ok('the app and the database hold the same cap', app_cap == sql_cap, (app_cap, sql_cap))
CAP = app_cap
app_scanners = int(re.search(r'devicesPerSpace:\s*(\d+)', Path(ROOT, 'lib/devices/store.ts').read_text()).group(1))
sql_scanners = int(re.findall(r'if live >= (\d+) then', Path(ROOT, 'supabase/migrations/20270402130000_device_caps.sql').read_text())[1])
ok('the app and the database hold the same scanner cap', app_scanners == sql_scanners, (app_scanners, sql_scanners))
SCANNERS = app_scanners

with pgfix.database() as db:
    a, b = db.client(), db.client()            # two staff consoles (simulated)
    a.q(STUBS)
    for suffix in SCHEMA:
        db.migration(a, suffix, ROOT)
    a.q(f"""insert into profiles values ('{MEMBER}', 'local-member', 'Local Member'), ('{OTHER}', 'second-member', 'Second Member'),
              ('{THIRD}', 'third-member', 'Third Member'), ('{FOURTH}', 'fourth-member', 'Fourth Member');
            insert into spaces values ('{STUDIO}', 'sample-studio', 'Sample Studio'), ('{STUDIO2}', 'second-studio', 'Second Studio');""")

    # ── The defect, before the migration: count, count, insert, insert ─────────────────────────────
    for _ in range(CAP - 1): a.q(mint_sql(OTHER))
    seen = [a.q(live_sql(OTHER)), b.q(live_sql(OTHER))]
    a.q(mint_sql(OTHER)); b.q(mint_sql(OTHER))
    ok('BEFORE the migration two consoles both pass the count and the member ends over the cap',
       seen == [str(CAP - 1)] * 2 and a.q(live_sql(OTHER)) == str(CAP + 1), (seen, a.q(live_sql(OTHER))))

    db.migration(a, 'device_caps', ROOT)
    db.migration(a, 'device_caps', ROOT)
    ok('the drafted migration can run twice', a.q("select count(*) from pg_trigger where tgname = 'member_cards_hold_cap'") == '1')
    ok('a member already over the cap keeps every card', a.q(live_sql(OTHER)) == str(CAP + 1))
    ok('and gets no more', refused(attempt(a, mint_sql(OTHER))))

    # ── Immediately below, at and above the cap, one console ───────────────────────────────────────
    for _ in range(CAP - 1): a.q(mint_sql(MEMBER))
    ok('below the cap a card is written', a.q(live_sql(MEMBER)) == str(CAP - 1) and attempt(a, mint_sql(MEMBER)) is not None
       and a.q(live_sql(MEMBER)) == str(CAP))
    r = attempt(a, mint_sql(MEMBER))
    ok('at the cap the next card is refused with the reason the app reads', refused(r), r)
    ok('a retry of the refused write is refused again and adds nothing', refused(attempt(b, mint_sql(MEMBER))) and a.q(live_sql(MEMBER)) == str(CAP))

    # ── Two consoles at the same moment, one place left: repeated, because one lucky run proves little
    for round_ in range(8):
        a.q(f"delete from member_cards where profile_id = '{THIRD}'")
        for _ in range(CAP - 1): a.q(mint_sql(THIRD))
        r = race([a, b], [mint_sql(THIRD), mint_sql(THIRD)])
        if not (sum(refused(x) for x in r) == 1 and a.q(live_sql(THIRD)) == str(CAP)):
            raise AssertionError(f'round {round_}: {r} live={a.q(live_sql(THIRD))}')
    ok('two consoles racing for the last place: one card is written, one is refused, every round of 8', True)

    # ── Eight writers at once from nothing ───────────────────────────────────────────────────────────
    many = [a, b] + [db.client() for _ in range(6)]
    r = race(many, [mint_sql(FOURTH) for _ in many])
    ok('eight writers at once leave exactly the cap', a.q(live_sql(FOURTH)) == str(CAP) and sum(refused(x) for x in r) == len(many) - CAP, r)

    # ── The second writer waits for the first to finish, then decides ──────────────────────────────
    a.q(f"delete from member_cards where profile_id = '{THIRD}'")
    for _ in range(CAP - 1): a.q(mint_sql(THIRD))
    a.q('begin'); a.q(mint_sql(THIRD))
    box = {}
    t = threading.Thread(target=lambda: box.setdefault('r', attempt(b, mint_sql(THIRD)))); t.start()
    time.sleep(0.4)
    ok('while one console is mid-write the other waits', t.is_alive())
    a.q('rollback'); t.join()
    ok('when the first write is abandoned the waiting one goes through', box['r'] is not None and not str(box['r']).startswith('ERR')
       and a.q(live_sql(THIRD)) == str(CAP), box)

    # ── Scope: another Space, another member, a counter scanner, a card switched off ───────────────
    ok('a member at the Frequency-wide cap can still get a card at a Space', not str(attempt(a, mint_sql(MEMBER, STUDIO))).startswith('ERR'))
    for _ in range(CAP - 1): a.q(mint_sql(MEMBER, STUDIO))
    ok('that Space holds its own cap', refused(attempt(a, mint_sql(MEMBER, STUDIO))))
    ok('a second Space is not held by the first', not str(attempt(b, mint_sql(MEMBER, STUDIO2))).startswith('ERR'))
    dev = a.q(f"insert into scanner_devices (space_id, label, secret_hash) values ('{STUDIO2}', 'Front counter', '{tok()}') returning id")
    for _ in range(CAP - 2): a.q(mint_sql(MEMBER, STUDIO2))
    scanner = lambda: (f"insert into member_cards (profile_id, space_id, token_hash, issued_by) "
                       f"values ('{MEMBER}', '{STUDIO2}', '{tok()}', '{dev}') returning id")   # mirror of issueCardForHandle
    r = race([a, b], [scanner(), mint_sql(MEMBER, STUDIO2)])
    ok('a counter scanner and a console racing for the last place: one card', sum(refused(x) for x in r) == 1
       and a.q(live_sql(MEMBER, STUDIO2)) == str(CAP), r)
    one = a.q(f"select id from member_cards where profile_id = '{MEMBER}' and space_id is null limit 1")
    a.q(f"update member_cards set active = false, revoked_at = now() where id = '{one}'")
    ok('switching a card off frees one place, and only one', not str(attempt(a, mint_sql(MEMBER))).startswith('ERR')
       and refused(attempt(a, mint_sql(MEMBER))))
    ok('a card written switched off is not counted or refused', not str(attempt(a,
       f"insert into member_cards (profile_id, token_hash, active) values ('{MEMBER}', '{tok()}', false) returning id")).startswith('ERR'))

    # ── Counter scanners: the cap for one Space (mirror of registerScannerDevice / FromConsole) ────
    reg = lambda space: f"insert into scanner_devices (space_id, label, secret_hash) values ('{space}', 'Counter', '{tok()}') returning id"
    live_scanners = lambda space: a.q(f"select count(*) from scanner_devices where space_id = '{space}' and active")
    scanner_refused = lambda r: isinstance(r, str) and r.startswith(CAP_REFUSED) and 'scanner_device_cap' in r
    for _ in range(SCANNERS - 1): a.q(reg(STUDIO))
    ok('below the scanner cap a scanner is registered', live_scanners(STUDIO) == str(SCANNERS - 1))
    r = race([a, b], [reg(STUDIO), reg(STUDIO)])
    ok('an owner and a console racing for the last scanner place: one scanner', sum(scanner_refused(x) for x in r) == 1
       and live_scanners(STUDIO) == str(SCANNERS), r)
    ok('at the cap the next scanner is refused, and again on retry', scanner_refused(attempt(a, reg(STUDIO))) and scanner_refused(attempt(b, reg(STUDIO))))
    ok('a second Space is not held by the first', live_scanners(STUDIO2) == '1' and not str(attempt(a, reg(STUDIO2))).startswith('ERR'))
    gone = a.q(f"select id from scanner_devices where space_id = '{STUDIO}' limit 1")
    a.q(f"update scanner_devices set active = false, revoked_at = now() where id = '{gone}' and space_id = '{STUDIO}'")   # mirror of revokeScannerDevice
    ok('revoking a scanner frees one place, and only one', not str(attempt(a, reg(STUDIO))).startswith('ERR') and scanner_refused(attempt(a, reg(STUDIO))))
    ok('the revoked scanner stays revoked and its cards stay', a.q(f"select active from scanner_devices where id = '{gone}'") == 'f')

    # ── The chip binding says what it did (mirror of bindConsoleCard) ──────────────────────────────
    card = a.q(f"select id from member_cards where profile_id = '{MEMBER}' and space_id is null and active limit 1")
    bind = lambda c, card_id, chip, scope='space_id is null': c.q(
        f"update member_cards set uid_hash = '{chip}' where id = '{card_id}' and uid_hash is null and {scope} returning id")
    same = lambda c, card_id, chip, scope='space_id is null': c.q(
        f"select id from member_cards where id = '{card_id}' and uid_hash = '{chip}' and {scope}")
    chip1, chip2 = tok(), tok()
    ok('binding a card that does not exist changes no row', bind(a, uid(999), chip1) is None and same(a, uid(999), chip1) is None)
    ok("binding a member card as a Space's card changes no row", bind(a, card, chip1, f"space_id = '{STUDIO}'") is None
       and same(a, card, chip1, f"space_id = '{STUDIO}'") is None)
    ok('the first binding takes the chip', bind(a, card, chip1) == card)
    ok('the same binding sent again changes no row but finds its own chip there', bind(b, card, chip1) is None and same(b, card, chip1) == card)
    ok('another chip for the same card is refused', bind(b, card, chip2) is None and same(b, card, chip2) is None
       and a.q(f"select uid_hash from member_cards where id = '{card}'") == chip1)

    # ── A card face's first save from two clients (mirror of saveFaceRow) ──────────────────────────
    first = lambda x: f"insert into card_faces (space_id, mode, link_url) values ('{STUDIO}', 'link', 'https://example.test/{x}')"
    r = race([a, b], [first('one'), first('two')])
    lost = [i for i, x in enumerate(r) if isinstance(x, str) and x.startswith('ERR 23505')]
    ok('two first saves at once: the owner index lets one in and refuses the other with 23505', len(lost) == 1
       and a.q(f"select count(*) from card_faces where space_id = '{STUDIO}'") == '1', r)
    loser = ('one', 'two')[lost[0]]
    (a, b)[lost[0]].q(f"update card_faces set mode = 'link', link_url = 'https://example.test/{loser}' where space_id = '{STUDIO}'")
    ok('the refused save then updates the row that now exists, so neither is lost',
       a.rows(f"select mode, link_url from card_faces where space_id = '{STUDIO}'") == [('link', f'https://example.test/{loser}')])
    ok("another Space's face is untouched", a.q(f"select count(*) from card_faces where space_id = '{STUDIO2}'") == '0')

print(f'{passed} checks passed on real PostgreSQL (simulated consoles and scanners, no hardware)')
