#!/usr/bin/env python3
"""Hunts on real PostgreSQL 17: a venue Space that is suspended, archived or otherwise not active closes
its stops, in the claim command and in the finish, the same way a withdrawn partner's do.
Run: PGFIX_DIR=<path-b>/bin python3 test/local-db/hunts_space_suspension_claim.py

SIMULATION, not a physical check: no printed code, NFC tag or phone. Each phone and the platform
operator's browser is SIMULATED as an independent database client.

Part 1 runs the claim command as it is before 20270402120100 and shows the defect (a suspended Space's
code still credits). Part 2 loads 20270402120100_hunt_inactive_space_closes_stops.sql and proves the
fix. What is mirrored, not run: the app's own reads. `closed_now()` repeats lib/hunts/live-closures.ts
(a pulled code, a partner not in force, a Space not active); the graph rule is proven in
lib/hunts/graph/withdrawn.test.ts."""
import hashlib, json, os, sys, threading, time
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
ORGANISER, STEWARD_SHOP, STEWARD_CAFE = uid(7), uid(8), uid(9)
STUDIO, SHOP, CAFE = uid(11), uid(12), uid(13)     # Sample Studio runs both routes; Sample Print Shop and Sample Cafe are partners
HUNT, VERSION, HUNT_B, VERSION_B = uid(21), uid(22), uid(23), uid(24)
NODE1, NODE2, NODE3, NODE4 = uid(31), uid(32), uid(33), uid(34)
QR1, NFC2, B1, B2 = uid(41), uid(42), uid(43), uid(44)   # QR1 at the Studio, NFC2 at the Shop; B1 at the Studio, B2 at the Cafe
member = lambda n: uid(1000 + n)
run_of = lambda n: uid(2000 + n)
sha = lambda s: hashlib.sha256(s.encode()).hexdigest()

passed = 0
def ok(name, cond, got=None):
    global passed
    if not cond: raise AssertionError(f'{name}: {got}')
    passed += 1; print('ok ', name)

STUBS = """
create table public.profiles (id uuid primary key, handle text, display_name text);
-- The real column also carries check (status in ('active','suspended','archived')), from
-- supabase/migrations/20260619000000_spaces_tenancy.sql. It is left off this stub on purpose: the
-- 'paused' case below proves the command closes a stop for ANY status that is not 'active', including
-- one a later migration might add. The scripts that do carry the real check are
-- hunts_organiser_removal_finish.py and hunts_fallback_suspension_guard.py.
create table public.spaces (id uuid primary key, slug text, name text, owner_profile_id uuid, status text not null default 'active');
create table public.nodes (id uuid primary key default gen_random_uuid());
"""
SCHEMA = ['hunts_schema', 'hunt_runs', 'hunt_outbox', 'hunt_claim_apply', 'hunt_staff_review', 'hunt_rewards',
          'hunt_reward_redeem', 'hunt_claim_progress_guard', 'hunt_claim_hold', 'hunt_partner_state',
          'hunt_teams_editions', 'hunt_edition_grace', 'hunt_claim_choice_group', 'hunt_finished_keeps_collecting',
          'hunt_reward_finale_seat', 'hunt_run_finish']

def together(jobs):
    out = [None] * len(jobs); gate = threading.Barrier(len(jobs))
    def run(i):
        gate.wait(); out[i] = jobs[i]()
    ts = [threading.Thread(target=run, args=(i,)) for i in range(len(jobs))]
    [t.start() for t in ts]; [t.join() for t in ts]
    return out

def claim_sql(n, mission, placement, key=None):
    actor, run = member(n), run_of(n)
    evidence = f'node:{placement}'
    request = sha(json.dumps([actor, run, mission, placement, evidence, 'signed_node']))
    return f"select public.hunt_claim_apply('{actor}','{run}','{mission}','{placement}','{evidence}','signed_node','{key or sha(f'{n}-{mission}')}','{request}',null)::text"
def claim_full(c, *a, **k): return json.loads(c.q(claim_sql(*a, **k)))
def claim(c, *a, **k): return claim_full(c, *a, **k)['result']
def finish_sql(n, credited, closed):
    said = 'null' if closed is None else f"'{{{','.join(closed)}}}'::uuid[]"
    return f"select public.hunt_run_finish('{run_of(n)}', {credited}, {said})::text"
def finish(c, *a): return json.loads(c.q(finish_sql(*a)))

# Mirror of lib/hunts/live-closures.ts: pulled, partner not in force, or venue Space not active.
CLOSED = """select coalesce(string_agg(distinct mp.placement_id::text, ',' order by mp.placement_id::text), '')
  from public.hunt_mission_placements mp join public.hunt_placements p on p.id = mp.placement_id
 where mp.version_id = '{version}'
   and (p.revoked_at is not null
     or exists (select 1 from public.hunt_partners hp where hp.hunt_id = mp.hunt_id and hp.space_id = mp.venue_space_id
          and not (hp.status = 'accepted' and hp.effective_at is not null and hp.effective_at <= now() and (hp.revoked_at is null or hp.revoked_at > now())))
     or exists (select 1 from public.spaces s where s.id = mp.venue_space_id and s.status <> 'active'))"""
def closed_now(c, version=None): return [x for x in (c.q(CLOSED.format(version=version or VERSION)) or '').split(',') if x]

with pgfix.database() as db:
    a, b, c = db.client(), db.client(), db.client()   # two phones, and the platform operator's browser
    a.q(STUBS)
    for s in SCHEMA: db.migration(a, s, ROOT)

    for i, n in [(ORGANISER, 'Sample Organiser'), (STEWARD_SHOP, 'Shop Steward'), (STEWARD_CAFE, 'Cafe Steward')]:
        a.q(f"insert into public.profiles (id, display_name) values ('{i}', '{n}')")
    for i, n in [(STUDIO, 'Sample Studio'), (SHOP, 'Sample Print Shop'), (CAFE, 'Sample Cafe')]:
        a.q(f"insert into public.spaces (id, name) values ('{i}', '{n}')")

    def publish(hunt, version, slug, nodes, placements, venues, partners):
        a.q(f"""
          insert into public.hunts (id, slug, visibility, owner_space_id, status, created_by) values ('{hunt}', '{slug}', 'private', '{STUDIO}', 'draft', '{ORGANISER}');
          insert into public.hunt_versions (id, hunt_id, version_no, status) values ('{version}', '{hunt}', 1, 'draft');
          insert into public.hunt_missions (version_id, hunt_id, mission_key, title) values ('{version}', '{hunt}', 'stop-1', 'Stop one'), ('{version}', '{hunt}', 'stop-2', 'Stop two');
          insert into public.hunt_nodes (id, hunt_id, custodian_space_id) values ('{nodes[0]}', '{hunt}', '{STUDIO}'), ('{nodes[1]}', '{hunt}', '{STUDIO}');
          insert into public.hunt_placements (id, hunt_id, hunt_node_id, slug, medium) values
            ('{placements[0]}', '{hunt}', '{nodes[0]}', '{slug}-01', 'qr'), ('{placements[1]}', '{hunt}', '{nodes[1]}', '{slug}-02', 'nfc');
        """)
        for space, steward in partners:
            a.q(f"""insert into public.hunt_partners (hunt_id, space_id, status, invited_by, invitee_profile_id, accepted_by, effective_at, terms_version, permitted_roles)
                    values ('{hunt}', '{space}', 'accepted', '{ORGANISER}', '{steward}', '{steward}', now() - interval '1 hour', 'sample-terms', '{{operator}}')""")
        a.q(f"""
          insert into public.hunt_mission_placements (version_id, hunt_id, mission_key, placement_id, venue_space_id) values
            ('{version}', '{hunt}', 'stop-1', '{placements[0]}', '{venues[0]}'), ('{version}', '{hunt}', 'stop-2', '{placements[1]}', '{venues[1]}');
          update public.hunt_versions set status = 'published', content_hash = 'sample-hash', published_at = now() where id = '{version}';
          update public.hunts set current_version_id = '{version}', status = 'live', visibility = 'unlisted' where id = '{hunt}';
        """)
    publish(HUNT, VERSION, 'sample-shop-route', (NODE1, NODE2), (QR1, NFC2), (STUDIO, SHOP), [(SHOP, STEWARD_SHOP)])
    publish(HUNT_B, VERSION_B, 'sample-cafe-route', (NODE3, NODE4), (B1, B2), (STUDIO, CAFE), [(CAFE, STEWARD_CAFE)])
    RACERS = range(40, 100)
    for n in list(range(1, 20)) + list(RACERS):
        a.q(f"insert into public.profiles (id, display_name) values ('{member(n)}', 'Local Member {n}')")
        hunt, version = (HUNT_B, VERSION_B) if n in (15, 16) else (HUNT, VERSION)
        a.q(f"insert into public.hunt_runs (id, hunt_id, version_id, subject_profile_id) values ('{run_of(n)}', '{hunt}', '{version}', '{member(n)}')")
    count = lambda sql: int(a.q(sql))
    credits = lambda n: count(f"select count(*) from public.hunt_progress where run_id='{run_of(n)}' and disposition='credited'")
    state = lambda n: a.q(f"select state from public.hunt_runs where id='{run_of(n)}'")
    audits = lambda n: count(f"select count(*) from public.hunt_audit where run_id='{run_of(n)}' and action='run_completed'")
    def set_space(client, space, status): return client.q(f"update public.spaces set status='{status}' where id='{space}' returning status")

    # ── Part 1: the command before 20270402120100 ──
    ok('Member 1 confirms the Shop stop while the Shop is active', claim(a, 1, 'stop-2', NFC2) == 'credited')
    set_space(c, SHOP, 'suspended')
    ok('DEFECT before the fix: a scan at the suspended Shop is still credited', claim(a, 2, 'stop-2', NFC2) == 'credited' and credits(2) == 1)
    claim(a, 3, 'stop-1', QR1)
    r = finish(a, 3, 1, [NFC2])
    ok('before the fix the finish does not count the suspended Shop out, and says so without counts_spaces',
       r == {'result': 'stale_closures'} and state(3) == 'active', r)
    set_space(c, SHOP, 'active')

    # ── Part 2: load the fix ──
    name = db.migration(a, 'hunt_inactive_space_closes_stops', ROOT)
    DEFS = "select md5(pg_get_functiondef('public.hunt_run_finish(uuid,integer,uuid[])'::regprocedure) || pg_get_functiondef('public.hunt_claim_apply(uuid,uuid,text,uuid,text,text,text,text,integer)'::regprocedure))"
    before = a.q(DEFS)
    db.migration(a, 'hunt_inactive_space_closes_stops', ROOT)
    ok(f'{name} loads twice and leaves the same two functions', before == a.q(DEFS))
    ok('with every Space active nothing changes: Member 4 confirms both stops', [claim(a, 4, 'stop-1', QR1), claim(a, 4, 'stop-2', NFC2)] == ['credited', 'credited'])

    for status in ('suspended', 'archived', 'paused'):
        set_space(c, SHOP, status)
        r = claim_full(a, 5, 'stop-2', NFC2, key=sha(f'5-{status}'))
        ok(f'a scan at the Shop while its Space is {status} answers venue_not_active (space_inactive) and writes nothing',
           r.get('result') == 'venue_not_active' and r.get('why') == 'space_inactive' and credits(5) == 0
           and count(f"select count(*) from public.hunt_claims where run_id='{run_of(5)}'") == 0
           and count(f"select count(*) from public.hunt_command_keys where actor_profile_id='{member(5)}'") == 0, r)
    set_space(c, SHOP, 'suspended')
    ok('the Studio stop on the same Trail still credits', claim(a, 5, 'stop-1', QR1) == 'credited')
    r = claim_full(a, 1, 'stop-2', NFC2)
    ok('Member 1, who confirmed the Shop stop before the suspension, keeps it: the same request replays as credited',
       r.get('result') == 'credited' and r.get('replayed') is True and credits(1) == 1, r)
    ok('a new request for a stop already held at the suspended Shop adds nothing and takes nothing away',
       claim(a, 1, 'stop-2', NFC2, key=sha('1-again')) in ('venue_not_active', 'already_credited') and credits(1) == 1)

    # ── The Trail stays finishable on the stops that are left ──
    ok('the app reads the Shop placement as closed', closed_now(a) == [NFC2])
    r = finish(a, 5, 1, closed_now(a))
    ok('Member 5 finishes on the Studio stop alone, once', r['result'] == 'finished' and (state(5), audits(5)) == ('completed', 1), r)
    ok('a second call reads already and adds no audit row', finish(b, 5, 1, closed_now(b))['result'] == 'already' and audits(5) == 1)
    ok('Member 4, with both stops, finishes by the published rule', finish(a, 4, 2, None)['result'] == 'finished')
    r = finish(a, 3, 1, [])
    ok('a finish decided before the suspension (no stop counted out) is refused as stale, marked counts_spaces',
       r == {'result': 'stale_closures', 'counts_spaces': True} and state(3) == 'active', r)

    # ── Reinstated: the Space takes visits again at once ──
    set_space(c, SHOP, 'active')
    r = finish(a, 3, 1, [NFC2])
    ok('once the Shop is active again a finish that counted it out is refused', r.get('result') == 'stale_closures' and state(3) == 'active', r)
    ok('and the app reads no closed placement', closed_now(a) == [])
    ok('Member 3 confirms the Shop stop at the reinstated Space', claim(a, 3, 'stop-2', NFC2) == 'credited' and credits(3) == 2)
    ok('Member 5, who finished while it was closed, can still collect it', claim(a, 5, 'stop-2', NFC2) == 'credited' and state(5) == 'completed')

    # ── A second Space is unaffected ──
    set_space(c, SHOP, 'suspended')
    ok('with the Shop suspended, the Cafe stop on another Trail credits', [claim(a, 15, 'stop-1', B1), claim(a, 15, 'stop-2', B2)] == ['credited', 'credited'])
    ok('and that Trail has no closed placement', closed_now(a, VERSION_B) == [])
    claim(a, 16, 'stop-1', B1)
    r = finish(a, 16, 1, [B2])
    ok('a finish on the Cafe Trail that counts the Cafe out is refused: the Shop suspension lends it nothing', r.get('result') == 'stale_closures' and state(16) == 'active', r)
    set_space(c, CAFE, 'archived')
    ok('archiving the Cafe closes its stop and leaves the Shop Trail as it was', closed_now(a, VERSION_B) == [B2] and closed_now(a) == [NFC2])
    set_space(c, CAFE, 'active'); set_space(c, SHOP, 'active')

    # ── THE RACE 1: a claim in flight holds the Space; the suspension waits for it ──
    a.q('begin')
    ok('race 1: Member 6 claim runs inside an open transaction', json.loads(a.q(claim_sql(6, 'stop-2', NFC2)))['result'] == 'credited')
    done = {}
    t = threading.Thread(target=lambda: done.update(status=set_space(c, SHOP, 'suspended'), at=time.time()))
    t.start(); time.sleep(0.4)
    ok('race 1: the suspension waits while the claim is not committed', 'status' not in done)
    committed = time.time(); a.q('commit'); t.join()
    ok('race 1: it lands after the claim commits, and the visit stands', done.get('status') == 'suspended' and done['at'] >= committed and credits(6) == 1, done)
    ok('race 1: the next scan is refused', claim(b, 7, 'stop-2', NFC2) == 'venue_not_active' and credits(7) == 0)
    set_space(c, SHOP, 'active')

    # ── THE RACE 2: the suspension is in flight; a claim waits, then reads it ──
    c.q('begin'); set_space(c, SHOP, 'suspended')
    got = {}
    t = threading.Thread(target=lambda: got.update(r=claim(a, 8, 'stop-2', NFC2)))
    t.start(); time.sleep(0.4)
    ok('race 2: a claim waits while the suspension is not committed', 'r' not in got)
    c.q('commit'); t.join()
    ok('race 2: after the suspension commits the waiting claim is refused, with nothing written', got.get('r') == 'venue_not_active' and credits(8) == 0, got)
    c.q('begin'); set_space(c, SHOP, 'active')
    t = threading.Thread(target=lambda: got.update(r2=claim(a, 8, 'stop-2', NFC2, key=sha('8-retry'))))
    t.start(); time.sleep(0.3); c.q('rollback'); t.join()
    ok('race 2: a reinstatement that is rolled back credits nothing', got.get('r2') == 'venue_not_active' and credits(8) == 0, got)
    set_space(c, SHOP, 'active')

    # ── THE RACE 3: two phones scanning one after another while the suspension lands mid-route ──
    half = len(RACERS) // 2
    def phone(client, ns):
        def go():
            seen = []
            for n in ns:
                seen.append(claim(client, n, 'stop-2', NFC2)); time.sleep(0.002)
            return seen
        return go
    def operator():
        time.sleep(0.06); return set_space(c, SHOP, 'suspended')
    out = together([phone(a, list(RACERS)[:half]), phone(b, list(RACERS)[half:]), operator])
    ok('race 3: the Shop was suspended mid-route', out[2] == 'suspended')
    for label, seen in (('first', out[0]), ('second', out[1])):
        cut = seen.index('venue_not_active') if 'venue_not_active' in seen else len(seen)
        ok(f'race 3: the {label} phone is credited up to the suspension and refused at every scan after it',
           all(s == 'credited' for s in seen[:cut]) and all(s == 'venue_not_active' for s in seen[cut:]) and 0 < cut < len(seen), (cut, len(seen)))
    said = sum(s == 'credited' for o in out[:2] for s in o)
    wrote = count(f"select count(*) from public.hunt_progress p join public.hunt_runs r on r.id = p.run_id where r.subject_profile_id in ({','.join(repr(member(n)) for n in RACERS)}) and p.disposition='credited'")
    ok('race 3: every credited answer has one progress row and no refused scan has any', said == wrote and said > 0, (said, wrote))

    # ── The Space that runs the Hunt (no partner row) closes its own stop the same way ──
    set_space(c, STUDIO, 'suspended')
    ok('a scan at the suspended home Space is refused', claim(a, 9, 'stop-1', QR1) == 'venue_not_active')
    ok('with both Spaces inactive every placement reads closed, which the app shows as no stop left', closed_now(a) == sorted([QR1, NFC2]))
    set_space(c, STUDIO, 'active'); set_space(c, SHOP, 'active')
    ok('both active again: Member 9 walks the whole Trail', [claim(a, 9, 'stop-1', QR1), claim(a, 9, 'stop-2', NFC2)] == ['credited', 'credited'])

    # ── No browser role can call either command ──
    a.q("grant usage on schema public to authenticated, anon")
    for role in ('authenticated', 'anon'):
        x = db.client(); x.q(f"set role {role}; set request.jwt.claim.sub = '{member(10)}'; set request.jwt.claim.role = '{role}'")
        x.q(claim_sql(10, 'stop-1', QR1), expect='42501'); x.q(finish_sql(10, 0, None), expect='42501')
        ok(f'{role}: cannot call hunt_claim_apply or hunt_run_finish', True)

print(f'\n{passed} checks passed on real PostgreSQL (simulated devices; no physical QR, NFC or print).')
