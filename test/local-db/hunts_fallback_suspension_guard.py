#!/usr/bin/env python3
"""Hunts on real PostgreSQL 17: the app's guard for a venue Space suspended inside one claim request,
WITHOUT migration 20270402120100, and what it cannot close. Then the same sequences WITH the migration.
Run: PGFIX_DIR=<path-b>/bin python3 test/local-db/hunts_fallback_suspension_guard.py

SIMULATION, not a physical check: no printed code, NFC tag or phone. Each phone and the platform staff
member who suspends the Space is SIMULATED as an independent database client.

What runs for real: the repo's own Hunt migrations and the claim command in them (first without, then
with 20270402120100), every constraint the void touches, and the row locks. What is mirrored: `guard()`
is lib/hunts/claim-space-guard.ts `claimAtActiveSpace`, step for step, with each PostgREST call written
as the SQL it becomes. Its branches are proven against the TypeScript in
lib/hunts/claim-space-guard.test.ts. The hooks `between` and `after_credit` place another client's
write at an exact point inside the request, which is how each remaining gap is SHOWN, not guessed.

Checks named REMAINS are not defects of the guard. They are what no application code can close without
a lock in the database, and they are listed in the guard's own file."""
import hashlib, json, os, sys, threading, time
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
ORGANISER, STEWARD = uid(7), uid(8)
STUDIO, SHOP = uid(11), uid(12)      # Sample Studio runs the route; Sample Print Shop hosts its one stop
HUNT, VERSION, NODE, QR = uid(21), uid(22), uid(31), uid(41)
member = lambda n: uid(100 + n)      # invented players: Local Member is 1
run_of = lambda n: uid(200 + n)
sha = lambda s: hashlib.sha256(s.encode()).hexdigest()

passed = 0
def ok(name, cond, got=None):
    global passed
    if not cond: raise AssertionError(f'{name}: {got}')
    passed += 1; print('ok ', name)

STUBS = """
create table public.profiles (id uuid primary key, handle text, display_name text);
create table public.spaces (id uuid primary key, slug text, name text, owner_profile_id uuid,
  status text not null default 'active' check (status in ('active', 'suspended', 'archived')));
create table public.nodes (id uuid primary key default gen_random_uuid());
"""
SCHEMA = ['hunts_schema', 'hunt_runs', 'hunt_outbox', 'hunt_claim_apply', 'hunt_staff_review', 'hunt_rewards',
          'hunt_reward_redeem', 'hunt_claim_progress_guard', 'hunt_claim_hold', 'hunt_partner_state',
          'hunt_teams_editions', 'hunt_edition_grace', 'hunt_claim_choice_group', 'hunt_finished_keeps_collecting',
          'hunt_reward_finale_seat', 'hunt_run_finish']

def command_sql(actor, run, evidence, key, request):
    return f"select public.hunt_claim_apply('{actor}','{run}','stop-1','{QR}','{evidence}','signed_node','{key}','{request}',null)::text"
def claim_sql(n, key):
    """The claim as lib/hunts/claim-store.ts sends it: evidence is the placement, the key is fixed per run and placement."""
    evidence = f'node:{QR}'
    return command_sql(member(n), run_of(n), evidence, key, sha(json.dumps([member(n), run_of(n), 'stop-1', QR, evidence, 'signed_node'])))
play_key = lambda n: sha(f'play:{member(n)}:{run_of(n)}:{QR}')   # app/(main)/hunts/[slug]/play/actions.ts

SPACE = f"select status from public.spaces where id='{SHOP}'"
SUSPEND = f"update public.spaces set status='suspended' where id='{SHOP}'"
REINSTATE = f"update public.spaces set status='active' where id='{SHOP}'"

def guard(c, n, between=None, after_credit=None):
    """Mirror of lib/hunts/claim-space-guard.ts claimAtActiveSpace for member n. Returns the step it ended on."""
    venue = c.q(f"select venue_space_id from public.hunt_mission_placements where version_id='{VERSION}' and mission_key='stop-1' and placement_id='{QR}'")
    if c.q(f"select status from public.spaces where id='{venue}'") != 'active': return 'refused'      # step 1
    if between: between()
    out = json.loads(c.q(claim_sql(n, play_key(n))))                                                   # step 2
    if out['result'] != 'credited' or out.get('replayed'): return out['result']
    claim = out['claim_id']
    if after_credit: after_credit()
    if c.q(f"select status from public.spaces where id='{venue}'") == 'active': return 'credited'      # step 3
    subject = c.q(f"select subject_profile_id from public.hunt_runs where id='{run_of(n)}'")            # step 4
    asked = json.loads(c.q(command_sql(subject, run_of(n), f'space-rule:{claim}', f'space-rule:{claim}', sha(f'space-rule:{claim}'))))
    if asked['result'] == 'venue_not_active' and asked.get('why') == 'space_inactive': return 'credited'
    gone = c.rows(f"delete from public.hunt_progress where run_id='{run_of(n)}' and mission_key='stop-1' and credited_claim_id='{claim}' and disposition='credited' returning run_id")
    if len(gone) != 1: return 'credit_stands'                                                          # step 5
    c.q(f"update public.hunt_claims set state='reversed', reason='venue_space_inactive', evidence_id='void:{claim}' where id='{claim}' and state='accepted'")
    c.q(f"insert into public.hunt_compensations (hunt_id, run_id, claim_id, reason) values ('{HUNT}','{run_of(n)}','{claim}','The venue Space stopped being active while this visit was being confirmed.')")
    c.q(f"delete from public.hunt_outbox where consumer='projection' and event_id='claim-{claim}' and status='pending'")
    c.q(f"delete from public.hunt_command_keys where action='claim_apply' and hunt_id='{HUNT}' and response_ref->>'claim_id'='{claim}'")
    c.q(f"""insert into public.hunt_audit (hunt_id, run_id, action, target_kind, target_id, after_state) values ('{HUNT}','{run_of(n)}','claim_voided','claim','{claim}',
            '{{"mission_key":"stop-1","placement_id":"{QR}","venue_space_id":"{venue}","reason":"venue_space_inactive"}}')""")
    return 'voided'

def build(db, with_migration, members):
    a = db.client()
    a.q(STUBS)
    for s in SCHEMA: db.migration(a, s, ROOT)
    if with_migration: db.migration(a, 'hunt_inactive_space_closes_stops', ROOT)
    for i, n in [(ORGANISER, 'Sample Organiser'), (STEWARD, 'Shop Steward')] + [(member(n), f'Member {n}') for n in range(1, members + 1)]:
        a.q(f"insert into public.profiles (id, display_name) values ('{i}', '{n}')")
    a.q(f"insert into public.spaces (id, name) values ('{STUDIO}', 'Sample Studio'), ('{SHOP}', 'Sample Print Shop')")
    a.q(f"""
      insert into public.hunts (id, slug, visibility, owner_space_id, status, created_by) values ('{HUNT}', 'sample-one-stop', 'private', '{STUDIO}', 'draft', '{ORGANISER}');
      insert into public.hunt_versions (id, hunt_id, version_no, status) values ('{VERSION}', '{HUNT}', 1, 'draft');
      insert into public.hunt_missions (version_id, hunt_id, mission_key, title) values ('{VERSION}', '{HUNT}', 'stop-1', 'Sample Print Shop');
      insert into public.hunt_nodes (id, hunt_id, custodian_space_id) values ('{NODE}', '{HUNT}', '{STUDIO}');
      insert into public.hunt_placements (id, hunt_id, hunt_node_id, slug, medium) values ('{QR}', '{HUNT}', '{NODE}', 'sample-one-stop-01', 'qr');
      insert into public.hunt_partners (hunt_id, space_id, status, invited_by, invitee_profile_id, accepted_by, effective_at, terms_version, permitted_roles)
        values ('{HUNT}', '{SHOP}', 'accepted', '{ORGANISER}', '{STEWARD}', '{STEWARD}', now() - interval '1 hour', 'sample-terms', '{{operator}}');
      insert into public.hunt_mission_placements (version_id, hunt_id, mission_key, placement_id, venue_space_id) values ('{VERSION}', '{HUNT}', 'stop-1', '{QR}', '{SHOP}');
      update public.hunt_versions set status = 'published', content_hash = 'sample-hash', published_at = now() where id = '{VERSION}';
      update public.hunts set current_version_id = '{VERSION}', status = 'live', visibility = 'unlisted' where id = '{HUNT}';
    """)
    for n in range(1, members + 1):
        a.q(f"insert into public.hunt_runs (id, hunt_id, version_id, subject_profile_id) values ('{run_of(n)}', '{HUNT}', '{VERSION}', '{member(n)}')")
    return a

def readers(a):
    count = lambda sql: int(a.q(sql))
    return dict(
        credits=lambda n: count(f"select count(*) from public.hunt_progress where run_id='{run_of(n)}' and disposition='credited'"),
        rows=lambda table, n: count(f"select count(*) from public.{table} where run_id='{run_of(n)}'"),
        claims=lambda n: sorted(tuple(r) for r in a.rows(f"select state, coalesce(reason,''), left(evidence_id, 5) from public.hunt_claims where run_id='{run_of(n)}'")),
        keys=lambda: count(f"select count(*) from public.hunt_command_keys where hunt_id='{HUNT}'"),
        outbox=lambda n: count(f"select count(*) from public.hunt_outbox where aggregate_id='{run_of(n)}'"),
        voids=lambda n: count(f"select count(*) from public.hunt_audit where run_id='{run_of(n)}' and action='claim_voided'"),
        state=lambda n: a.q(f"select state from public.hunt_runs where id='{run_of(n)}'"),
    )

# ══ Without 20270402120100: the guard is all there is ══
with pgfix.database() as db:
    a = build(db, False, 40); b, staff = db.client(), db.client()
    r = readers(a)

    # The defect the guard is for: the command before the migration never reads the Space.
    a.q(SUSPEND)
    ok('the command before the migration credits a visit at a suspended Space', json.loads(a.q(claim_sql(1, play_key(1))))['result'] == 'credited' and r['credits'](1) == 1)
    ok('the guard refuses the same visit before the command, and writes nothing', guard(a, 2) == 'refused' and (r['credits'](2), r['rows']('hunt_claims', 2), r['outbox'](2)) == (0, 0, 0))
    a.q(REINSTATE)
    ok('an active Space is credited through the guard as before', guard(a, 3) == 'credited' and r['credits'](3) == 1 and r['voids'](3) == 0)

    # A suspension that lands between the guard's first read and the command.
    keys_before = r['keys']()
    ok('suspended after the first read: the command credits, and the guard voids it in the same request',
       guard(a, 4, between=lambda: staff.q(SUSPEND)) == 'voided' and r['credits'](4) == 0)
    ok('void: the claim is kept as reversed with its reason, and its evidence id is freed', r['claims'](4) == [('reversed', 'venue_space_inactive', 'void:')], r['claims'](4))
    ok('void: one compensation row and one claim_voided audit row', (r['rows']('hunt_compensations', 4), r['voids'](4)) == (1, 1))
    ok('void: the undelivered outbox event and the stored "credited" answer are gone', (r['outbox'](4), r['keys']()) == (0, keys_before))
    ok('void: asking the command which rule it runs wrote nothing',
       int(a.q("select count(*) from public.hunt_claims where evidence_id like 'space-rule:%'")) == 0
       and int(a.q("select count(*) from public.hunt_command_keys where idempotency_key like 'space-rule:%'")) == 0)
    ok('void: the run is still active, with its revision moved on', r['state'](4) == 'active')
    ok('while it stays suspended the same member is refused', guard(a, 4) == 'refused')
    staff.q(REINSTATE)
    ok('once the Space is active again, the same code and the same key confirm the stop, as a new credit',
       guard(b, 4) == 'credited' and r['credits'](4) == 1 and r['claims'](4) == [('accepted', '', 'node:'), ('reversed', 'venue_space_inactive', 'void:')], r['claims'](4))
    ok('and a second tap replays that credit', json.loads(b.q(claim_sql(4, play_key(4)))).get('replayed') is True and r['credits'](4) == 1)

    # ── What the guard cannot close without a lock in the database ──
    ok('REMAINS (a): a visit credited an instant BEFORE the suspension is voided too, because the second read cannot tell the order',
       guard(a, 5, after_credit=lambda: staff.q(SUSPEND)) == 'voided' and r['credits'](5) == 0)
    staff.q(REINSTATE)
    ok('REMAINS (b): a Space suspended and reinstated between the two reads is never seen, so a visit credited during the suspension stands',
       guard(a, 6, between=lambda: staff.q(SUSPEND), after_credit=lambda: staff.q(REINSTATE)) == 'credited' and r['credits'](6) == 1)
    def other_device_finishes():
        staff.q(SUSPEND)
        box['finish'] = json.loads(b.q(f"select public.hunt_run_finish('{run_of(7)}', 1, null)::text"))['result']
    box = {}
    ok('REMAINS (c): another device that reads the credit before the void finishes the run on it, and the finish stays',
       guard(a, 7, between=None, after_credit=other_device_finishes) == 'voided' and box['finish'] == 'finished' and (r['state'](7), r['credits'](7)) == ('completed', 0), box)
    staff.q(REINSTATE)

    # ── Many phones at once while the Space is suspended once and stays suspended ──
    clients = [db.client() for _ in range(8)]
    answers = {}
    gate = threading.Barrier(len(clients) + 1)
    def phone(i):
        gate.wait()
        for n in range(10 + i, 40, 8):      # each phone works through its own members, one request after another
            answers[n] = guard(clients[i], n)
    def suspender():
        # Suspend once a few of the storm's visits are in, so the suspension lands among requests in flight.
        gate.wait()
        while int(staff.q(f"select count(*) from public.hunt_progress where run_id in ({','.join(repr(run_of(n)) for n in range(10, 40))})")) < 4: pass
        staff.q(SUSPEND)
    ts = [threading.Thread(target=phone, args=(i,)) for i in range(len(clients))] + [threading.Thread(target=suspender)]
    [t.start() for t in ts]; [t.join() for t in ts]
    kinds = sorted(set(answers.values()))
    ok('storm: every request ended as credited, voided or refused', set(kinds) <= {'credited', 'voided', 'refused'} and len(answers) == 30, kinds)
    ok('storm: a credit remains for exactly the requests the guard answered credited, and for no other',
       all((r['credits'](n) == 1) == (answers[n] == 'credited') for n in answers), {n: (answers[n], r['credits'](n)) for n in answers if (r['credits'](n) == 1) != (answers[n] == 'credited')})
    ok('storm: every voided request left one reversed claim and one audit row, and every refused one left nothing',
       all((r['claims'](n), r['voids'](n)) == ([('reversed', 'venue_space_inactive', 'void:')], 1) for n in answers if answers[n] == 'voided')
       and all(r['rows']('hunt_claims', n) == 0 for n in answers if answers[n] == 'refused'))
    ok('storm: the Space was suspended while requests were in flight (some were credited before it, some refused after it)',
       'credited' in kinds and 'refused' in kinds, {k: list(answers.values()).count(k) for k in kinds})
    print('    storm answers:', {k: list(answers.values()).count(k) for k in kinds})

# ══ With 20270402120100: the command decides under its own lock, and the guard stands back ══
with pgfix.database() as db:
    a = build(db, True, 6); b, staff = db.client(), db.client()
    r = readers(a)
    ok('with the migration: an active Space is credited through the guard', guard(a, 1) == 'credited' and r['credits'](1) == 1)
    ok('with the migration: suspended after the first read, the command itself refuses and nothing is written',
       guard(a, 2, between=lambda: staff.q(SUSPEND)) == 'venue_not_active' and (r['credits'](2), r['rows']('hunt_claims', 2), r['voids'](2)) == (0, 0, 0))
    staff.q(REINSTATE)
    ok('with the migration, (a) is closed: a visit credited an instant before the suspension is KEPT',
       guard(a, 3, after_credit=lambda: staff.q(SUSPEND)) == 'credited' and (r['credits'](3), r['voids'](3), r['claims'](3)) == (1, 0, [('accepted', '', 'node:')]))
    ok('with the migration: asking the command which rule it runs wrote nothing',
       int(a.q("select count(*) from public.hunt_claims where evidence_id like 'space-rule:%'")) == 0
       and int(a.q("select count(*) from public.hunt_command_keys where idempotency_key like 'space-rule:%'")) == 0)
    staff.q(REINSTATE)
    # The lock that the app cannot have: a suspension in flight makes the command wait, then it reads it.
    staff.q('begin'); staff.q(SUSPEND)
    box = {}
    t = threading.Thread(target=lambda: box.update(r=json.loads(b.q(claim_sql(4, play_key(4))))))
    t.start(); time.sleep(0.5)
    ok('with the migration: a claim waits while a suspension is not committed', t.is_alive() and r['credits'](4) == 0)
    staff.q('commit'); t.join()
    ok('with the migration: once it commits the claim reads it and is refused', (box['r']['result'], box['r'].get('why'), r['credits'](4)) == ('venue_not_active', 'space_inactive', 0), box)
    staff.q(REINSTATE)
    # And the other order: a claim in flight makes the suspension wait.
    b.q('begin'); first = json.loads(b.q(claim_sql(5, play_key(5))))
    t = threading.Thread(target=lambda: staff.q(SUSPEND))
    t.start(); time.sleep(0.5)
    ok('with the migration: a suspension waits while a claim is not committed', first['result'] == 'credited' and t.is_alive())
    b.q('commit'); t.join()
    ok('with the migration: the visit that came first is kept', r['credits'](5) == 1 and a.q(SPACE) == 'suspended')

print(f'\n{passed} checks passed on real PostgreSQL (simulated devices; no physical QR, NFC or print).')
