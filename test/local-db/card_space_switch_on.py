#!/usr/bin/env python3
"""Membership Card on real PostgreSQL 17: a Space switches back on a card its holder switched off.
Run: PGFIX_DIR=<path-b>/bin python3 test/local-db/card_space_switch_on.py

Proves the drafted migration 20270402060100: the holder's own pause is remembered on the row, only the
Space that issued the card can switch it back on, a card the Space revoked or staff replaced never
comes back, the staffer who did it is recorded, the card cap holds, and two staff pressing at the same
moment switch one card on once.

SIMULATION, not a physical check: no NFC chip, reader or phone is involved. Two Space staff, a second
Space's staff and the member's phone are SIMULATED as independent database clients. The statements
marked "mirror" repeat the SQL shape the app's service-role queries send (lib/devices/store.ts,
lib/member-cards/store.ts). WHO may call the function is the app's gate (scannerOwnerGate, proven with
a mocked session in lib/devices/switch-back-on.test.ts); this script proves what the database does once
the call is made."""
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
STAFF_A, STAFF_B, STAFF_2 = uid(21), uid(22), uid(23)   # two Sample Studio staff, one Second Studio staff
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
SCHEMA = ['qr_codes_dynamic_links', 'scanner_devices', 'badge_requests', 'member_card_faces']
# Every Path B proposal that touches member_cards, in file order.
PROPOSALS = ['member_card_replacement', 'member_card_space_switch_on', 'device_caps', 'member_card_cap_on_switch_on']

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
    """Mirror of the card insert: issueCardForHandle (a counter scanner, face False) and issueCardFromConsole."""
    sp = f"'{space}'" if space else 'null'
    fs = sp if face else 'null'
    return f"insert into member_cards (profile_id, space_id, face_space_id, token_hash, uid_hash) values ('{profile}', {sp}, {fs}, '{tok()}', '{tok()}') returning id"

# Mirror of setMyCardActive(false): the holder's own lost-card switch, which now leaves its mark.
pause_sql = lambda card, profile: (f"update member_cards set active = false, revoked_at = now(), paused_by_holder_at = now() "
                                   f"where id = '{card}' and profile_id = '{profile}' and face_space_id is null and active returning id")
# Mirror of setMyCardActive(true): Frequency-wide cards only.
member_on_sql = lambda card, profile: (f"update member_cards set active = true, revoked_at = null "
                                       f"where id = '{card}' and profile_id = '{profile}' and face_space_id is null and space_id is null returning id")
# Mirror of revokeMemberCard: the Space's own revoke. It names no mark.
revoke_sql = lambda card, space: f"update member_cards set active = false, revoked_at = clock_timestamp() where id = '{card}' and space_id = '{space}' returning id"
on_sql = lambda card, space, actor: f"select public.space_switch_member_card_on('{card}', '{space}', '{actor}')"

MIG = Path(ROOT, 'supabase/migrations/20270402060100_member_card_space_switch_on.sql')
ok('the drafted migration exists', MIG.exists(), str(MIG))
CAP = int(re.search(r'cardsPerMember:\s*(\d+)', Path(ROOT, 'lib/devices/store.ts').read_text()).group(1))
ok('the switch-on function holds the same cap as the app', set(re.findall(r'if live >= (\d+) then', MIG.read_text())) == {str(CAP)})

with pgfix.database() as db:
    a, b, other, m = db.client(), db.client(), db.client(), db.client()   # two Sample Studio staff, Second Studio's staff, the member's phone
    a.q(STUBS)
    for suffix in SCHEMA:
        db.migration(a, suffix, ROOT)
    for _ in range(2):
        for suffix in PROPOSALS:
            db.migration(a, suffix, ROOT)
    ok('the four card proposals load in file order, twice', True)
    a.q(f"""insert into profiles values ('{MEMBER}', 'local-member', 'Local Member'), ('{OTHER}', 'second-member', 'Second Member'),
              ('{THIRD}', 'third-member', 'Third Member'), ('{STAFF_A}', 'studio-staff-a', 'Studio Staff A'),
              ('{STAFF_B}', 'studio-staff-b', 'Studio Staff B'), ('{STAFF_2}', 'second-staff', 'Second Studio Staff');
            insert into spaces values ('{STUDIO}', 'sample-studio', 'Sample Studio'), ('{STUDIO2}', 'second-studio', 'Second Studio');""")
    ok('the function is closed to browser roles', a.q("""select bool_or(has_function_privilege(r, 'public.space_switch_member_card_on(uuid, uuid, uuid)', 'execute'))
        from unnest(array['anon', 'authenticated']) r""") == 'f'
       and a.q("select has_function_privilege('service_role', 'public.space_switch_member_card_on(uuid, uuid, uuid)', 'execute')") == 't')

    card_row = lambda card: a.rows(f"select active, revoked_at is null, paused_by_holder_at is not null, switched_on_by, switched_on_at is not null from member_cards where id = '{card}'")[0]
    def live(profile, space=None):
        scope = f"space_id = '{space}'" if space else 'space_id is null'
        return int(a.q(f"select count(*) from member_cards where profile_id = '{profile}' and active and {scope}"))

    # ── The holder pauses, the Space switches it back on ───────────────────────────────────────────
    card = a.q(mint_sql(MEMBER, STUDIO))
    ok('the holder switches their Space-issued card off, and the row remembers it was them', m.q(pause_sql(card, MEMBER)) == card
       and card_row(card) == ('f', 'f', 't', None, 'f'), card_row(card))
    ok('pressing off again changes no row', m.q(pause_sql(card, MEMBER)) is None and card_row(card)[2] == 't')
    ok('the holder still cannot switch it back on themselves', m.q(member_on_sql(card, MEMBER)) is None and card_row(card)[0] == 'f')
    ok('another Space is told the card is not theirs, and nothing changes', other.q(on_sql(card, STUDIO2, STAFF_2)) == 'not_found'
       and card_row(card) == ('f', 'f', 't', None, 'f'), card_row(card))
    ok('the Space that issued it switches it back on, and the staffer is recorded', a.q(on_sql(card, STUDIO, STAFF_A)) == 'ok'
       and card_row(card) == ('t', 't', 'f', STAFF_A, 't'), card_row(card))
    ok('pressing it again answers ok and keeps the first staffer', b.q(on_sql(card, STUDIO, STAFF_B)) == 'ok' and card_row(card)[3] == STAFF_A)
    ok('the card can be paused and switched back on again, by the other staffer this time', m.q(pause_sql(card, MEMBER)) == card
       and b.q(on_sql(card, STUDIO, STAFF_B)) == 'ok' and card_row(card) == ('t', 't', 'f', STAFF_B, 't'), card_row(card))

    # ── What never comes back ──────────────────────────────────────────────────────────────────────
    revoked = a.q(mint_sql(MEMBER, STUDIO))
    a.q(revoke_sql(revoked, STUDIO))
    ok('a card the Space revoked is refused, by its own Space too', a.q(on_sql(revoked, STUDIO, STAFF_A)) == 'revoked' and card_row(revoked)[0] == 'f')
    both = a.q(mint_sql(MEMBER, STUDIO))
    m.q(pause_sql(both, MEMBER))
    ok('a Space revoke after the holder\'s pause wipes the holder\'s mark', a.q(revoke_sql(both, STUDIO)) == both and card_row(both)[2] == 'f')
    ok('so that card is revoked for good', a.q(on_sql(both, STUDIO, STAFF_A)) == 'revoked' and card_row(both)[0] == 'f')
    ok('the holder pressing off on a revoked card cannot turn it into a paused one', m.q(pause_sql(revoked, MEMBER)) is None
       and a.q(on_sql(revoked, STUDIO, STAFF_A)) == 'revoked')
    lost, new = a.q(mint_sql(MEMBER, STUDIO)), a.q(mint_sql(MEMBER, STUDIO))
    m.q(pause_sql(lost, MEMBER))
    ok('staff replace the paused card', a.q(f"select public.replace_member_card('{lost}', '{new}')") == 'ok')
    ok('a replaced card is refused, whoever asks', a.q(on_sql(lost, STUDIO, STAFF_A)) == 'replaced' and card_row(lost)[0] == 'f')
    ok('and the plain update is refused by the database as before', attempt(a,
       f"update member_cards set active = true, revoked_at = null where id = '{lost}'").startswith('ERR 23514'))
    legacy = a.q(mint_sql(MEMBER, STUDIO))
    a.q(f"alter table member_cards disable trigger user; update member_cards set active = false, revoked_at = now() where id = '{legacy}'; alter table member_cards enable trigger user")
    ok('a card switched off before this migration, by nobody on record, counts as revoked', a.q(on_sql(legacy, STUDIO, STAFF_A)) == 'revoked')
    wide = a.q(mint_sql(MEMBER))
    m.q(pause_sql(wide, MEMBER))
    ok('a Frequency-wide card is never a Space\'s to switch on', a.q(on_sql(wide, STUDIO, STAFF_A)) == 'not_found' and card_row(wide)[0] == 'f')
    ok('its holder switches it on, and the mark is cleared', m.q(member_on_sql(wide, MEMBER)) == wide and card_row(wide)[:3] == ('t', 't', 'f'))
    ok('an unknown card and a missing staffer are refused', a.q(on_sql(uid(999), STUDIO, STAFF_A)) == 'not_found'
       and a.q(f"select public.space_switch_member_card_on('{card}', '{STUDIO}', null)") == 'not_found')

    # ── The same card, two staff, the same moment ──────────────────────────────────────────────────
    for round_ in range(8):
        a.q(f"delete from member_cards where profile_id = '{OTHER}'")
        c = a.q(mint_sql(OTHER, STUDIO)); m.q(pause_sql(c, OTHER))
        r = race([a, b], [on_sql(c, STUDIO, STAFF_A), on_sql(c, STUDIO, STAFF_B)])
        who = card_row(c)[3]
        if not (r == ['ok', 'ok'] and live(OTHER, STUDIO) == 1 and who in (STAFF_A, STAFF_B)):
            raise AssertionError(f'round {round_}: {r} live={live(OTHER, STUDIO)} who={who}')
    ok('two staff pressing at once: both are told ok, the card is on once and one staffer is recorded, every round of 8', True)

    # ── The cap ────────────────────────────────────────────────────────────────────────────────────
    a.q(f"delete from member_cards where profile_id = '{THIRD}'")
    cards = [a.q(mint_sql(THIRD, STUDIO)) for _ in range(CAP)]
    m.q(pause_sql(cards[0], THIRD)); a.q(mint_sql(THIRD, STUDIO))
    ok('at the cap the paused card is refused with a reason, not an error', a.q(on_sql(cards[0], STUDIO, STAFF_A)) == 'cap'
       and live(THIRD, STUDIO) == CAP and card_row(cards[0]) == ('f', 'f', 't', None, 'f'), card_row(cards[0]))
    a.q(revoke_sql(cards[1], STUDIO))
    ok('after the Space revokes another card, it comes back', a.q(on_sql(cards[0], STUDIO, STAFF_A)) == 'ok' and live(THIRD, STUDIO) == CAP)
    for round_ in range(8):
        a.q(f"delete from member_cards where profile_id = '{THIRD}'")
        cards = [a.q(mint_sql(THIRD, STUDIO)) for _ in range(CAP)]
        m.q(pause_sql(cards[0], THIRD)); m.q(pause_sql(cards[1], THIRD)); a.q(mint_sql(THIRD, STUDIO))
        r = race([a, b], [on_sql(cards[0], STUDIO, STAFF_A), on_sql(cards[1], STUDIO, STAFF_B)])
        if not (sorted(r) == ['cap', 'ok'] and live(THIRD, STUDIO) == CAP):
            raise AssertionError(f'round {round_}: {r} live={live(THIRD, STUDIO)}')
    ok('two staff switching two paused cards on for the last place: one ok, one cap, every round of 8', True)
    for round_ in range(8):
        a.q(f"delete from member_cards where profile_id = '{THIRD}'")
        cards = [a.q(mint_sql(THIRD, STUDIO)) for _ in range(CAP)]
        m.q(pause_sql(cards[0], THIRD))
        r = race([a, b], [on_sql(cards[0], STUDIO, STAFF_A), mint_sql(THIRD, STUDIO)])
        won = (r[0] == 'ok') + (not str(r[1]).startswith('ERR'))
        if not (won == 1 and live(THIRD, STUDIO) == CAP and (r[0] == 'ok' or r[0] == 'cap')):
            raise AssertionError(f'round {round_}: {r} live={live(THIRD, STUDIO)}')
    ok('a switch-on racing a counter scanner writing a new card for the last place: exactly one wins, every round of 8', True)
    # ── A switch-on racing a replacement at five live cards (Codex checkpoint 4 acceptance) ────────
    rep = lambda o, n: f"select public.replace_member_card('{o}', '{n}')"
    for round_ in range(8):
        # Five live, one more paused by its holder. Staff replace a live card with another live one
        # while the Space switches the paused one back on: the place the replacement frees is the
        # only place there is.
        a.q(f"delete from member_cards where profile_id = '{THIRD}'")
        cards = [a.q(mint_sql(THIRD, STUDIO)) for _ in range(CAP)]
        m.q(pause_sql(cards[0], THIRD)); a.q(mint_sql(THIRD, STUDIO))
        r = race([a, b], [on_sql(cards[0], STUDIO, STAFF_A), rep(cards[1], cards[2])])
        if not (r[1] == 'ok' and r[0] in ('ok', 'cap') and live(THIRD, STUDIO) <= CAP
                and live(THIRD, STUDIO) == (CAP if r[0] == 'ok' else CAP - 1)):
            raise AssertionError(f'round {round_}: {r} live={live(THIRD, STUDIO)}')
    ok('a switch-on racing a replacement of another card at five live cards: never six, every round of 8', True)
    for round_ in range(8):
        # The paused card itself is being replaced while the Space switches it back on.
        a.q(f"delete from member_cards where profile_id = '{THIRD}'")
        cards = [a.q(mint_sql(THIRD, STUDIO)) for _ in range(CAP - 1)]
        m.q(pause_sql(cards[0], THIRD)); new = a.q(mint_sql(THIRD, STUDIO))     # four live, one paused
        r = race([a, b], [on_sql(cards[0], STUDIO, STAFF_A), rep(cards[0], new)])
        state = a.rows(f"select active, replaced_by from member_cards where id = '{cards[0]}'")[0]
        if not (r[1] == 'ok' and r[0] in ('ok', 'replaced') and state == ('f', new) and live(THIRD, STUDIO) == CAP - 1):
            raise AssertionError(f'round {round_}: {r} state={state} live={live(THIRD, STUDIO)}')
    ok('a switch-on racing the replacement of the same card: the replacement stands, the lost card ends off, every round of 8', True)
    ok('the member\'s cards at a second Space and Frequency-wide are untouched by all of it', live(THIRD, STUDIO2) == 0 and live(THIRD) == 0)

print(f'{passed} checks passed on real PostgreSQL (simulated staff and phone, no hardware)')
