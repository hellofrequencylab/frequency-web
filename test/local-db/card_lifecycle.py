#!/usr/bin/env python3
"""Membership Card on real PostgreSQL 17: a badge through write, first tap, retarget, loss and replacement.
Run: PGFIX_DIR=<path-b>/bin python3 test/local-db/card_lifecycle.py

SIMULATION, not a physical check: no NFC chip, reader or phone is involved. Two staff consoles and the
member's phone are SIMULATED as independent database clients. The statements marked "mirror" repeat the
SQL shape the app's service-role queries send (lib/devices/store.ts, lib/member-cards/store.ts); the
replacement itself is the real RPC from the drafted migration. Loads the repo's own migration files
over minimal stub tables."""
import os, sys, threading
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
MEMBER, OTHER = uid(1), uid(2)            # Local Member, a second invented member
STUDIO, STUDIO2 = uid(11), uid(12)        # Sample Studio, a second Space
h = lambda s: (s * 64)[:64]               # a 64-character stand-in for a sha256 hex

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
SCHEMA = ['qr_codes_dynamic_links', 'scanner_devices', 'badge_requests', 'member_card_faces', 'member_card_replacement']

def race(clients, sqls):
    """Run one statement per client at the same moment; return each result or its SQLSTATE."""
    out = [None] * len(clients); gate = threading.Barrier(len(clients))
    def run(i):
        gate.wait()
        try: out[i] = clients[i].q(sqls[i])
        except AssertionError as e: out[i] = 'ERR ' + str(e).split(':')[0]
    ts = [threading.Thread(target=run, args=(i,)) for i in range(len(clients))]
    [t.start() for t in ts]; [t.join() for t in ts]
    return out

def mint(c, profile, space=None, face_space=None, token='a'):
    """Mirror of issueCardFromConsole's insert: a numbered card, unbound until the chip is written."""
    sp = f"'{space}'" if space else 'null'; fs = f"'{face_space}'" if face_space else 'null'
    return c.q(f"""insert into member_cards (profile_id, space_id, face_space_id, card_number, token_hash)
      values ('{profile}', {sp}, {fs}, public.next_member_card_number(), '{h(token)}') returning id""")

def resolves(c, token):
    """Mirror of resolveTappedCard / findActiveCard: the row a tap or a counter scan would act on."""
    return c.q(f"select id from member_cards where token_hash = '{h(token)}' and active")

with pgfix.database() as db:
    a, b, m = db.client(), db.client(), db.client()   # two staff consoles and the member's phone (simulated)
    a.q(STUBS)
    for suffix in SCHEMA:
        db.migration(a, suffix, ROOT)
    db.migration(a, 'member_card_replacement', ROOT)
    ok('the drafted migration can run twice', True)
    a.q(f"""insert into profiles values ('{MEMBER}', 'local-member', 'Local Member'), ('{OTHER}', 'second-member', 'Second Member');
            insert into spaces values ('{STUDIO}', 'sample-studio', 'Sample Studio'), ('{STUDIO2}', 'second-studio', 'Second Studio');""")
    # The personal profile QR: one qr_codes row owned by the member (lib/qr owns this table; read only here).
    qr = a.q(f"""insert into qr_codes (slug, title, destination_type, target_url, owner_profile_id)
                 values ('lm-connect', 'Connect', 'url', 'https://example.test/people/local-member', '{MEMBER}') returning id""")
    qr_before = a.rows(f"select * from qr_codes where id = '{qr}'")

    # ── Write: two consoles mint at the same moment ────────────────────────────────────────────────
    ids = race([a, b], [f"""insert into member_cards (profile_id, card_number, token_hash)
        values ('{MEMBER}', public.next_member_card_number(), '{h(t)}') returning card_number""" for t in ('a', 'b')])
    ok('two consoles writing at once print two different numbers', len(set(ids)) == 2 and all(i.isdigit() for i in ids), ids)
    old = a.q(f"select id from member_cards where token_hash = '{h('a')}'")
    spare = a.q(f"select id from member_cards where token_hash = '{h('b')}'")
    ok('every card starts in its own slot', a.q("select count(distinct slot_id) from member_cards") == '2')
    ok('a second card with the same token is refused', a.q(
        f"insert into member_cards (profile_id, token_hash) values ('{OTHER}', '{h('a')}')", expect='23505') == '23505')

    # ── Activation: the chip is bound once, whoever asks twice (mirror of bindConsoleCard) ──────────
    race([a, b], [f"update member_cards set uid_hash = '{h(u)}' where id = '{old}' and uid_hash is null" for u in ('1', '2')])
    bound = a.q(f"select uid_hash from member_cards where id = '{old}'")
    ok('two activations at once bind exactly one chip', bound in (h('1'), h('2')), bound)
    a.q(f"update member_cards set uid_hash = '{h('3')}' where id = '{old}' and uid_hash is null")
    ok('activating again does not rebind the chip', a.q(f"select uid_hash from member_cards where id = '{old}'") == bound)

    # ── First tap: the token resolves, and the tap is counted ──────────────────────────────────────
    ok('first tap resolves the card', resolves(m, 'a') == old)
    m.q(f"insert into card_taps (card_id, owner_profile_id, kind) values ('{old}', '{MEMBER}', 'open')")

    # ── Retarget: one face per member, from two clients ────────────────────────────────────────────
    r = race([a, m], [f"insert into card_faces (profile_id, mode, link_url) values ('{MEMBER}', 'link', 'https://example.test/{x}')" for x in ('one', 'two')])
    ok('two first saves at once leave one face (the other save is refused and can be retried)',
       a.q(f"select count(*) from card_faces where profile_id = '{MEMBER}'") == '1' and sum(x == 'ERR 23505' for x in r) == 1, r)
    m.q(f"update card_faces set mode = 'link', link_url = 'https://example.test/three' where profile_id = '{MEMBER}'")
    m.q(f"update card_faces set mode = 'link', link_url = 'https://example.test/three' where profile_id = '{MEMBER}'")
    ok('retargeting twice leaves one face on the new link',
       a.rows(f"select mode, link_url from card_faces where profile_id = '{MEMBER}'") == [('link', 'https://example.test/three')])
    ok('a link face without a link is refused', m.q(
        f"update card_faces set link_url = null where profile_id = '{MEMBER}'", expect='23514') == '23514')
    ok('retargeting does not touch the card or its token', resolves(m, 'a') == old)

    # ── Loss: suspension twice and from two clients (mirror of setMyCardActive) ────────────────────
    off = f"update member_cards set active = false, revoked_at = now() where id = '{old}' and profile_id = '{MEMBER}'"
    race([m, a], [off, off]); m.q(off)
    ok('a suspended card stops resolving', resolves(m, 'a') is None)
    ok('suspension from another member changes nothing', a.q(
        f"update member_cards set active = true, revoked_at = null where id = '{old}' and profile_id = '{OTHER}' returning id") is None)
    ok('the profile QR row is untouched by suspension', a.rows(f"select * from qr_codes where id = '{qr}'") == qr_before)

    # ── Replacement ────────────────────────────────────────────────────────────────────────────────
    new = mint(a, MEMBER, token='n')
    rep = lambda c, o, n: c.q(f"select public.replace_member_card('{o}', '{n}')")
    ok('a card that was never written cannot replace one', rep(a, old, new) == 'new_not_written')
    a.q(f"update member_cards set uid_hash = '{h('4')}' where id = '{new}' and uid_hash is null")
    b.q(f"update member_cards set uid_hash = '{h('5')}' where id = '{spare}' and uid_hash is null")
    theirs = mint(a, OTHER, token='o'); a.q(f"update member_cards set uid_hash = '{h('6')}' where id = '{theirs}'")
    ok("another member's card cannot take the slot", rep(a, old, theirs) == 'mismatch')
    studio_card = mint(a, MEMBER, STUDIO, STUDIO, token='s'); a.q(f"update member_cards set uid_hash = '{h('7')}' where id = '{studio_card}'")
    studio2_card = mint(a, MEMBER, STUDIO2, STUDIO2, token='t'); a.q(f"update member_cards set uid_hash = '{h('8')}' where id = '{studio2_card}'")
    ok('a Space card cannot take a personal card slot', rep(a, old, studio_card) == 'mismatch')
    ok('a personal card cannot take a Space card slot', rep(a, studio_card, new) == 'mismatch')
    ok("one Space's card cannot take another Space's slot", rep(a, studio_card, studio2_card) == 'mismatch')
    ok('a card cannot replace itself', rep(a, old, old) == 'same_card')
    ok('an unknown card is not found', rep(a, old, uid(999)) == 'not_found')
    ok('nothing changed while every request above was refused',
       a.rows(f"select active, replaced_by from member_cards where id in ('{new}', '{spare}', '{studio_card}') order by 1, 2") == [('t', None)] * 3)

    # Two staff consoles hand out two different replacements for the same lost card at the same moment.
    r = race([a, b], [f"select public.replace_member_card('{old}', '{new}')", f"select public.replace_member_card('{old}', '{spare}')"])
    ok('two replacements at once: exactly one wins', sorted(r) == ['already_replaced', 'ok'], r)
    winner = new if r[0] == 'ok' else spare
    loser = spare if winner == new else new
    ok('the lost card points at the winner and is off',
       a.rows(f"select active, replaced_by from member_cards where id = '{old}'") == [('f', winner)])
    ok('the winner sits in the lost card slot and is live',
       a.q(f"select (select slot_id from member_cards where id = '{old}') = slot_id and active from member_cards where id = '{winner}'") == 't')
    ok('the losing card keeps its own slot', a.q(
        f"select count(*) from member_cards where slot_id = (select slot_id from member_cards where id = '{loser}')") == '1')
    ok('repeating the same replacement answers ok and changes nothing', rep(a, old, winner) == 'ok' and rep(b, old, winner) == 'ok'
       and a.q(f"select count(*) from member_cards where replaced_by = '{winner}'") == '1')
    ok('a second replacement for the same lost card is refused', rep(b, old, loser) == 'already_replaced')
    ok('the old badge stops resolving after replacement', resolves(m, 'a') is None)
    ok('the new badge resolves', resolves(m, 'n' if winner == new else 'b') == winner)

    # The member (or anyone holding the service role) tries to switch the replaced card back on.
    on = f"update member_cards set active = true, revoked_at = null where id = '{old}' and profile_id = '{MEMBER}'"
    ok('a replaced card cannot be switched back on', m.q(on, expect='23514') == '23514')
    r = race([m, a], [on, on])
    ok('nor from two clients at once', r == ['ERR 23514', 'ERR 23514'] and resolves(m, 'a') is None, r)
    ok('one live card per slot is a database rule', a.q(
        f"update member_cards set slot_id = (select slot_id from member_cards where id = '{winner}') where id = '{loser}'", expect='23505') == '23505')
    ok('exactly one live card in the replaced slot', a.q(
        f"select count(*) from member_cards where active and slot_id = (select slot_id from member_cards where id = '{old}')") == '1')
    again = rep(a, loser, winner)
    ok('a replacement that already took a slot cannot take a second one', again == 'new_in_use' and
       a.q(f"select replaced_by from member_cards where id = '{loser}'") is None, again)

    # The replacement can itself be lost and replaced later: the slot's history stays one line.
    third = mint(a, MEMBER, token='c'); a.q(f"update member_cards set uid_hash = '{h('9')}' where id = '{third}'")
    ok('a replacement can be replaced in turn', rep(a, winner, third) == 'ok')
    ok('still one live card in the slot', a.rows(
        f"select id from member_cards where active and slot_id = (select slot_id from member_cards where id = '{old}')") == [(third,)])

    # ── Space cards stay separate ──────────────────────────────────────────────────────────────────
    ok("the Space cards were never touched by the personal card's life",
       a.rows(f"select active, replaced_by from member_cards where id in ('{studio_card}', '{studio2_card}')") == [('t', None)] * 2)
    studio_new = mint(a, MEMBER, STUDIO, STUDIO, token='u'); a.q(f"update member_cards set uid_hash = '{h('0')}' where id = '{studio_new}'")
    ok('a Space card is replaced inside its own Space', rep(a, studio_card, studio_new) == 'ok')
    ok("the second Space's card is still live", resolves(m, 't') == studio2_card)

    # ── The profile QR never depended on any of it ─────────────────────────────────────────────────
    ok('the profile QR row is byte-for-byte unchanged after loss and replacement',
       a.rows(f"select * from qr_codes where id = '{qr}'") == qr_before)
    a.q(f"delete from member_cards where profile_id = '{MEMBER}'")
    ok('deleting every card leaves the profile QR in place', a.rows(f"select * from qr_codes where id = '{qr}'") == qr_before)
    links = a.rows("""select conrelid::regclass::text, confrelid::regclass::text from pg_constraint where contype = 'f'
        and ('member_cards'::regclass in (conrelid, confrelid) or 'card_faces'::regclass in (conrelid, confrelid))
        and ('qr_codes'::regclass in (conrelid, confrelid) or 'qr_scans'::regclass in (conrelid, confrelid))""")
    ok('no foreign key joins the card tables to the QR tables', links == [], links)
    ok('no trigger sits on member_cards', a.q("select count(*) from pg_trigger where tgrelid = 'member_cards'::regclass and not tgisinternal") == '0')

    # ── Who may call the replacement ───────────────────────────────────────────────────────────────
    for role in ('anon', 'authenticated'):
        a.q(f"set role {role}")
        ok(f'{role} cannot call the replacement', a.q(f"select public.replace_member_card('{old}', '{new}')", expect='42501') == '42501')
        ok(f'{role} cannot read or write cards', a.q("select count(*) from member_cards", expect='42501') == '42501')
        a.q('reset role')
    a.q('set role service_role')
    ok('the service role can call it', a.q(f"select public.replace_member_card('{uid(998)}', '{uid(999)}')") == 'not_found')
    a.q('reset role')

print(f'\n{passed} checks passed on real PostgreSQL (simulated clients, no NFC hardware)')
