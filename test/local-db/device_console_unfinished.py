#!/usr/bin/env python3
"""Device Studio on real PostgreSQL 17: a staff console card that was started and not finished.
Run: PGFIX_DIR=<path-b>/bin python3 test/local-db/device_console_unfinished.py

The console makes a card row, writes its link to a chip, then locks the chip to the row. Only the hash
of the link is stored, so a console that reloads in between cannot finish the card. This script first
shows what that left (the staffer starts again and the member holds two live cards), then loads the
drafted 20270402130200 and shows the same staffer finishing or abandoning the one card, from one
console and from two consoles at the same moment, without a second card ever appearing.

SIMULATION, not a physical check: no CyberUnicorn, NFC chip, reader, cable or phone is involved. Two
staff consoles (the same staffer in two browser tabs, or before and after a reload) and a second
staffer are SIMULATED as independent database clients. The statements marked "mirror" repeat the SQL
shape the app's service-role queries send (lib/devices/store.ts); the index and the cap are the real
ones from the drafted migrations."""
import os, sys, threading
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
MEMBER, OTHER = uid(1), uid(2)        # Local Member and a second invented member
STAFF, STAFF2 = uid(5), uid(6)        # two invented platform staffers
STUDIO, STUDIO2 = uid(11), uid(12)    # Sample Studio, a second Space
_n = [0]
def tok():
    """A fresh 64-character stand-in for a sha256 hex (a link hash or a chip hash)."""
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
SCHEMA = ['qr_codes_dynamic_links', 'scanner_devices', 'badge_requests', 'member_card_faces', 'member_card_replacement',
          'member_card_space_switch_on', 'member_card_space_pause', 'device_caps', 'member_card_cap_on_switch_on']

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

scope = lambda space: f"space_id = '{space}'" if space else 'space_id is null'
UNFINISHED = 'active and uid_hash is null and last_used_at is null and issued_by is null'

def old_mint_sql(profile, space=None):
    """Mirror of the card insert in issueCardFromConsole BEFORE this work (no staffer on the row)."""
    sp = f"'{space}'" if space else 'null'
    return f"insert into member_cards (profile_id, space_id, face_space_id, token_hash, issued_by) values ('{profile}', {sp}, {sp}, '{tok()}', null) returning id"
def mint_sql(staff, profile, space=None):
    """Mirror of the card insert in issueCardFromConsole: the staffer whose console made it is on the row."""
    sp = f"'{space}'" if space else 'null'
    return (f"insert into member_cards (profile_id, space_id, face_space_id, token_hash, issued_by, console_minted_by) "
            f"values ('{profile}', {sp}, {sp}, '{tok()}', null, '{staff}') returning id")
def resume_sql(staff, card, space, link):
    """Mirror of resumeConsoleCard: the same row gets a new link hash. Only the staffer's own unfinished card."""
    return (f"update member_cards set token_hash = '{link}' where id = '{card}' and console_minted_by = '{staff}' "
            f"and {UNFINISHED} and {scope(space)} returning id")
def abandon_sql(staff, card, space):
    """Mirror of abandonConsoleCard: delete the staffer's own unfinished card."""
    return (f"delete from member_cards where id = '{card}' and console_minted_by = '{staff}' and issued_by is null "
            f"and uid_hash is null and last_used_at is null and {scope(space)} returning id")
def bind_sql(card, space, chip, link):
    """Mirror of bindConsoleCard with the link the console wrote: a console holding an old link locks nothing."""
    return (f"update member_cards set uid_hash = '{chip}' where id = '{card}' and uid_hash is null and {scope(space)} "
            f"and token_hash = '{link}' returning id")
def discard_sql(card, space, link):
    """Mirror of discardConsoleCard with the link the console wrote: a console holding an old link deletes nothing."""
    return (f"delete from member_cards where id = '{card}' and issued_by is null and uid_hash is null and last_used_at is null "
            f"and {scope(space)} and token_hash = '{link}' returning id")

dup = lambda r: isinstance(r, str) and r.startswith('ERR 23505') and 'member_cards_one_unfinished_console_idx' in r
went = lambda r: r is not None and not str(r).startswith('ERR')

FIX = Path(ROOT, 'supabase/migrations/20270402130200_console_card_unfinished.sql')
ROUNDS = 8

with pgfix.database() as db:
    c1, c2, s2 = db.client(), db.client(), db.client()   # one staffer's two consoles, and a second staffer (all simulated)
    c1.q(STUBS)
    for suffix in SCHEMA:
        db.migration(c1, suffix, ROOT)
    c1.q(f"""insert into profiles values ('{MEMBER}', 'local-member', 'Local Member'), ('{OTHER}', 'second-member', 'Second Member'),
               ('{STAFF}', 'sample-staffer', 'Sample Staffer'), ('{STAFF2}', 'second-staffer', 'Second Staffer');
             insert into spaces values ('{STUDIO}', 'sample-studio', 'Sample Studio'), ('{STUDIO2}', 'second-studio', 'Second Studio');""")

    def cards(profile, space=None, where='true'):
        return int(c1.q(f"select count(*) from member_cards where profile_id = '{profile}' and {scope(space)} and {where}"))
    def wipe():
        c1.q('delete from member_cards')
    link_of = lambda card: c1.q(f"select token_hash from member_cards where id = '{card}'")

    # ── THE GAP, before 20270402130200 ─────────────────────────────────────────────────────────────
    first = c1.q(old_mint_sql(MEMBER))
    second = c2.q(old_mint_sql(MEMBER))   # the page reloaded: it has no card to finish, so it starts another
    ok('BEFORE the fix: a console that reloads and starts the same card again leaves the member with two live cards, one unlocked and unfindable',
       first != second and cards(MEMBER, None, UNFINISHED) == 2, cards(MEMBER))
    ok('BEFORE the fix: nothing on the row says whose console made it',
       c1.q("select count(*) from information_schema.columns where table_name = 'member_cards' and column_name = 'console_minted_by'") == '0')

    # ── The fix ────────────────────────────────────────────────────────────────────────────────────
    ok('the drafted fix exists', FIX.exists(), str(FIX))
    db.migration(c1, 'console_card_unfinished', ROOT)
    db.migration(c1, 'console_card_unfinished', ROOT)
    ok('the drafted fix can run twice', c1.q("select count(*) from pg_indexes where indexname = 'member_cards_one_unfinished_console_idx'") == '1')
    ok('the two cards from before are untouched and outside the new rule', cards(MEMBER) == 2
       and c1.q("select count(*) from member_cards where console_minted_by is not null") == '0')
    ok('older cards with no staffer on them are still written as before, any number up to the cap', went(attempt(c1, old_mint_sql(MEMBER))) and cards(MEMBER) == 3)
    ok('nothing more sensitive is stored: the one new column is a plain staff id, and the only link column is still the hash',
       c1.q("select data_type from information_schema.columns where table_name = 'member_cards' and column_name = 'console_minted_by'") == 'uuid'
       and c1.q("select string_agg(column_name, ',' order by column_name) from information_schema.columns where table_name = 'member_cards' and (column_name like '%token%' or column_name like '%url%' or column_name like '%link%')") == 'token_hash')
    wipe()

    # One console: start, reload, start again.
    card = c1.q(mint_sql(STAFF, MEMBER))
    r = attempt(c1, mint_sql(STAFF, MEMBER))
    ok('the same staffer starting the same member card again is refused while the first is unfinished', dup(r) and cards(MEMBER) == 1, r)
    ok('the refusal is the same from the staffer\'s other console', dup(attempt(c2, mint_sql(STAFF, MEMBER))) and cards(MEMBER) == 1)
    ok('a card for the same member at a Space is a different card and is not refused', went(attempt(c1, mint_sql(STAFF, MEMBER, STUDIO))) and cards(MEMBER, STUDIO) == 1)
    ok('and a second unfinished one at that same Space is refused', dup(attempt(c2, mint_sql(STAFF, MEMBER, STUDIO))) and cards(MEMBER, STUDIO) == 1)
    ok('a card at a second Space is not refused', went(attempt(c1, mint_sql(STAFF, MEMBER, STUDIO2))) and cards(MEMBER, STUDIO2) == 1)
    ok('a card for another member is not refused', went(attempt(c1, mint_sql(STAFF, OTHER))) and cards(OTHER) == 1)
    ok('a second staffer is not held up by the first staffer\'s unfinished card', went(attempt(s2, mint_sql(STAFF2, MEMBER))) and cards(MEMBER) == 2)

    # Resume: the same row, a new link.
    before = link_of(card); new_link = tok()
    ok('the staffer finishes the same card after a reload: the row keeps its id and gets a new link hash',
       c2.q(resume_sql(STAFF, card, None, new_link)) == card and link_of(card) == new_link and before != new_link and cards(MEMBER) == 2)
    ok('a second staffer cannot take over that card', s2.q(resume_sql(STAFF2, card, None, tok())) is None and link_of(card) == new_link)
    ok('a second staffer cannot abandon that card', s2.q(abandon_sql(STAFF2, card, None)) is None and cards(MEMBER) == 2)
    ok('the card cannot be taken over under another scope', c2.q(resume_sql(STAFF, card, STUDIO, tok())) is None and link_of(card) == new_link)
    ok('the console that still holds the OLD link locks nothing', c1.q(bind_sql(card, None, tok(), before)) is None
       and c1.q(f"select uid_hash is null from member_cards where id = '{card}'") == 't')
    ok('the console that still holds the OLD link deletes nothing', c1.q(discard_sql(card, None, before)) is None and cards(MEMBER) == 2)
    chip = tok()
    ok('the console with the current link locks the chip', c2.q(bind_sql(card, None, chip, new_link)) == card)
    ok('a locked card is finished: it can no longer be taken over or abandoned', c2.q(resume_sql(STAFF, card, None, tok())) is None
       and c2.q(abandon_sql(STAFF, card, None)) is None and link_of(card) == new_link and cards(MEMBER) == 2)
    ok('once the card is locked the staffer can write the member another one', went(attempt(c1, mint_sql(STAFF, MEMBER))) and cards(MEMBER) == 3)

    # A card leaves "unfinished" by a first tap or by being switched off, too.
    wipe()
    card = c1.q(mint_sql(STAFF, MEMBER))
    c1.q(f"update member_cards set last_used_at = now() where id = '{card}'")
    ok('a card that was tapped at a counter is out in the world: it cannot be abandoned or taken over', c1.q(abandon_sql(STAFF, card, None)) is None
       and c1.q(resume_sql(STAFF, card, None, tok())) is None and cards(MEMBER) == 1)
    ok('and it no longer holds up the next card', went(attempt(c1, mint_sql(STAFF, MEMBER))) and cards(MEMBER) == 2)
    wipe()
    card = c1.q(mint_sql(STAFF, MEMBER))
    c1.q(f"update member_cards set active = false, revoked_at = now() where id = '{card}'")
    ok('a card that was switched off cannot be taken over, and no longer holds up the next card', c1.q(resume_sql(STAFF, card, None, tok())) is None
       and went(attempt(c1, mint_sql(STAFF, MEMBER))) and cards(MEMBER) == 2)

    # Abandon: the row goes, the next start is a first start.
    wipe()
    card = c1.q(mint_sql(STAFF, MEMBER))
    ok('the staffer abandons the unfinished card after a reload and it is gone', c2.q(abandon_sql(STAFF, card, None)) == card and cards(MEMBER) == 0)
    ok('abandoning it again changes nothing and is not an error', c2.q(abandon_sql(STAFF, card, None)) is None and c1.q(abandon_sql(STAFF, card, None)) is None)
    ok('after abandoning, the staffer starts the card fresh and the member holds exactly one', went(attempt(c1, mint_sql(STAFF, MEMBER))) and cards(MEMBER) == 1)

    # ── Two consoles at the same moment, repeated: one lucky run proves little. ───────────────────
    one = 0
    for _ in range(ROUNDS):
        wipe()
        r = race([c1, c2], [mint_sql(STAFF, MEMBER), mint_sql(STAFF, MEMBER)])
        one += sorted(map(dup, r)) == [False, True] and sum(map(went, r)) == 1 and cards(MEMBER) == 1
    ok(f'two consoles of one staffer starting the same card at the same moment: one card, the other refused, every round of {ROUNDS}', one == ROUNDS, one)

    one = 0
    for _ in range(ROUNDS):
        wipe()
        r = race([c1, c2], [mint_sql(STAFF, MEMBER, STUDIO), mint_sql(STAFF, MEMBER, STUDIO)])
        one += sorted(map(dup, r)) == [False, True] and cards(MEMBER, STUDIO) == 1
    ok(f'the same for a Space card, every round of {ROUNDS}', one == ROUNDS, one)

    good = 0
    for _ in range(ROUNDS):
        wipe()
        card = c1.q(mint_sql(STAFF, MEMBER))
        la, lb = tok(), tok()
        r = race([c1, c2], [resume_sql(STAFF, card, None, la), resume_sql(STAFF, card, None, lb)])
        now = link_of(card)
        winner, loser = (c1, c2) if now == la else (c2, c1)
        stale = lb if now == la else la
        good += (r == [card, card] and now in (la, lb) and cards(MEMBER) == 1
                 and loser.q(bind_sql(card, None, tok(), stale)) is None       # the console with the overwritten link locks nothing
                 and loser.q(discard_sql(card, None, stale)) is None           # and deletes nothing
                 and winner.q(bind_sql(card, None, tok(), now)) == card        # the console with the current link finishes
                 and cards(MEMBER) == 1 and cards(MEMBER, None, 'uid_hash is not null') == 1)
    ok(f'two consoles finishing the same card at the same moment: one row throughout, one link wins, only that console locks a chip, every round of {ROUNDS}', good == ROUNDS, good)

    good = 0
    for _ in range(ROUNDS):
        wipe()
        card = c1.q(mint_sql(STAFF, MEMBER))
        link = tok()
        r = race([c1, c2], [resume_sql(STAFF, card, None, link), abandon_sql(STAFF, card, None)])
        # The delete waits for or beats the update; either way the unfinished row is deleted and no second row appears.
        good += (r[1] == card and cards(MEMBER) == 0 and c1.q(bind_sql(card, None, tok(), link)) is None and cards(MEMBER) == 0)
    ok(f'one console finishing while the other abandons the same card: the card is gone, nothing is locked, never two cards, every round of {ROUNDS}', good == ROUNDS, good)

    good = 0
    for _ in range(ROUNDS):
        wipe()
        card = c1.q(mint_sql(STAFF, MEMBER))
        r = race([c1, c2], [abandon_sql(STAFF, card, None), abandon_sql(STAFF, card, None)])
        good += sorted(r, key=str) == sorted([card, None], key=str) and cards(MEMBER) == 0
    ok(f'two consoles abandoning the same card at the same moment: gone once, no error, every round of {ROUNDS}', good == ROUNDS, good)

    good = 0
    for _ in range(ROUNDS):
        wipe()
        card = c1.q(mint_sql(STAFF, MEMBER))
        r = race([c1, c2], [abandon_sql(STAFF, card, None), mint_sql(STAFF, MEMBER)])
        # The new start either waited for the delete (one new card) or was refused (no card). Never two.
        good += r[0] == card and cards(MEMBER) == (1 if went(r[1]) else 0) and (went(r[1]) or dup(r[1]))
    ok(f'one console abandoning while the other starts the card again: one card or none, never two, every round of {ROUNDS}', good == ROUNDS, good)

    # The cap is still the trigger's.
    wipe()
    for _ in range(5):
        cid = c1.q(mint_sql(STAFF, MEMBER)); c1.q(bind_sql(cid, None, tok(), link_of(cid)))
    r = attempt(c1, mint_sql(STAFF, MEMBER))
    ok('the cap of five still refuses a sixth finished-and-live card with its own reason', isinstance(r, str) and r.startswith('ERR 23514') and 'member_card_cap' in r and cards(MEMBER) == 5, r)

    # Rollback, as written in the migration header.
    c1.q('drop index if exists public.member_cards_one_unfinished_console_idx; alter table public.member_cards drop column if exists console_minted_by;')
    ok('the rollback in the migration header runs and leaves the cards in place', cards(MEMBER) == 5
       and c1.q("select count(*) from information_schema.columns where table_name = 'member_cards' and column_name = 'console_minted_by'") == '0')

print(f'\n{passed} checks passed on real PostgreSQL (SIMULATION: no board, chip, reader or phone).')
