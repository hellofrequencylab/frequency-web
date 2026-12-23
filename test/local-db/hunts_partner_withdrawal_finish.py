#!/usr/bin/env python3
"""Hunts on real PostgreSQL 17: a partner venue withdraws from a two-stop route, and the route is still
finished on the stop that is left, exactly once, with one reward.
Run: PGFIX_DIR=<path-b>/bin python3 test/local-db/hunts_partner_withdrawal_finish.py

SIMULATION, not a physical check: no printed code, NFC tag or phone. Each phone, each staff terminal and
the venue steward's browser is SIMULATED as an independent database client.

What runs for real: the repo's own Hunt migrations, with 20270402120000_hunt_run_finish.sql on top, and
the locks inside them. What is mirrored: the app's reads and its finish decision. `facts()` repeats the
reads lib/hunts/run-store.ts and lib/hunts/run-finish.ts make (the run's credited stops; the placements
closed right now by the rule in lib/hunts/closures.ts). `decide()` is the answer lib/hunts/graph gives
for THIS route (stops in order, the finish is the last stop); the graph rule itself is proven in
lib/hunts/graph/withdrawn.test.ts and is not re-proven here. `finish()` is run-finish.ts: decide, call
hunt_run_finish with the facts the decision rested on, and on a stale answer reread and decide once more."""
import hashlib, json, os, sys, threading, time
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
MEMBER, MEMBER2, MEMBER3, MEMBER4, MEMBER5 = (uid(n) for n in range(1, 6))   # Local Member and four more invented players
ORGANISER, STEWARD_SHOP, STEWARD_CAFE = uid(7), uid(8), uid(9)
STUDIO, SHOP, CAFE = uid(11), uid(12), uid(13)     # Sample Studio runs the route; Sample Print Shop and Sample Cafe are partners
HUNT, VERSION, HUNT_B, VERSION_B = uid(21), uid(22), uid(23), uid(24)
NODE1, NODE2, NODE3, NODE4 = uid(31), uid(32), uid(33), uid(34)
QR1, NFC2, B1, B2 = uid(41), uid(42), uid(43), uid(44)
RUN, RUN2, RUN3, RUN4, RUN5, RUN_B, RUN_GONE = (uid(n) for n in range(51, 58))
STOPS = {'stop-1': QR1, 'stop-2': NFC2}
sha = lambda s: hashlib.sha256(s.encode()).hexdigest()

passed = 0
def ok(name, cond, got=None):
    global passed
    if not cond: raise AssertionError(f'{name}: {got}')
    passed += 1; print('ok ', name)

STUBS = """
create table public.profiles (id uuid primary key, handle text, display_name text);
create table public.spaces (id uuid primary key, slug text, name text, owner_profile_id uuid);
create table public.nodes (id uuid primary key default gen_random_uuid());
"""
SCHEMA = ['hunts_schema', 'hunt_runs', 'hunt_outbox', 'hunt_claim_apply', 'hunt_staff_review', 'hunt_rewards',
          'hunt_reward_redeem', 'hunt_claim_progress_guard', 'hunt_claim_hold', 'hunt_partner_state',
          'hunt_teams_editions', 'hunt_edition_grace', 'hunt_claim_choice_group', 'hunt_finished_keeps_collecting',
          'hunt_reward_finale_seat']

def together(jobs):
    """Run each job in its own thread from one starting gun; return their answers in order."""
    out = [None] * len(jobs); gate = threading.Barrier(len(jobs))
    def run(i):
        gate.wait(); out[i] = jobs[i]()
    ts = [threading.Thread(target=run, args=(i,)) for i in range(len(jobs))]
    [t.start() for t in ts]; [t.join() for t in ts]
    return out

def claim_sql(actor, run, mission, placement, key):
    evidence = f'node:{placement}'
    request = sha(json.dumps([actor, run, mission, placement, evidence, 'signed_node']))
    return f"select public.hunt_claim_apply('{actor}','{run}','{mission}','{placement}','{evidence}','signed_node','{key}','{request}',null)::text"
def claim(c, *a): return json.loads(c.q(claim_sql(*a)))['result']
def grant_sql(actor, run, reward, key):
    return f"select public.hunt_reward_grant('{actor}','{run}','{reward}','{key}','{sha(json.dumps([actor, run, reward]))}')::text"
def grant(c, *a): return json.loads(c.q(grant_sql(*a)))

# Mirror of lib/hunts/closures.ts `closedPlacements` over the rows lib/hunts/run-store.ts reads.
CLOSED = """select coalesce(string_agg(distinct mp.placement_id::text, ',' order by mp.placement_id::text), '')
  from public.hunt_mission_placements mp join public.hunt_placements p on p.id = mp.placement_id
 where mp.version_id = '{version}'
   and (p.revoked_at is not null or exists (select 1 from public.hunt_partners hp
        where hp.hunt_id = mp.hunt_id and hp.space_id = mp.venue_space_id
          and not (hp.status = 'accepted' and hp.effective_at is not null and hp.effective_at <= now() and (hp.revoked_at is null or hp.revoked_at > now()))))"""
def facts(c, run, version=VERSION):
    credited = sorted(r[0] for r in c.rows(f"select mission_key from public.hunt_progress where run_id='{run}' and disposition='credited'"))
    closed = [x for x in (c.q(CLOSED.format(version=version)) or '').split(',') if x]
    return credited, closed
def decide(credited, closed, stops=STOPS):
    """Mirror of lib/hunts/graph for a route of stops in order: 'finished', 'ended' or 'not_finished'."""
    gone = [m for m, p in stops.items() if p in closed and m not in credited]
    still_open = [m for m, p in stops.items() if p not in closed]
    if list(stops)[-1] in credited: return 'finished'          # the published rule: the last stop
    if not still_open: return 'ended'
    if gone and credited and all(m in credited for m in stops if m not in gone): return 'finished'
    return 'not_finished'
def finish_sql(run, credited, closed):
    said = 'null' if closed is None else f"'{{{','.join(closed)}}}'::uuid[]"
    return f"select public.hunt_run_finish('{run}', {len(credited)}, {said})::text"
def finish(c, run, version=VERSION, stops=STOPS):
    """Mirror of lib/hunts/run-finish.ts finishRunIfDone: at most two attempts, never a loop."""
    for _ in range(2):
        credited, closed = facts(c, run, version)
        verdict = decide(credited, closed, stops)
        if verdict != 'finished': return verdict
        # A finish by the published rule (the last stop is credited) counted no stop out: it sends null.
        r = json.loads(c.q(finish_sql(run, credited, None if list(stops)[-1] in credited else closed)))['result']
        if r not in ('stale_progress', 'stale_closures'): return r
    return 'stale'

with pgfix.database() as db:
    a, b, c = db.client(), db.client(), db.client()   # two of the member's devices, and the venue steward's browser
    a.q(STUBS)
    for s in SCHEMA: db.migration(a, s, ROOT)
    name = db.migration(a, 'hunt_run_finish', ROOT)
    DEF = "select md5(pg_get_functiondef('public.hunt_run_finish(uuid,integer,uuid[])'::regprocedure))"
    before = a.q(DEF)
    db.migration(a, 'hunt_run_finish', ROOT)
    ok(f'{name} loads twice and leaves the same function', before == a.q(DEF))

    for i, n in [(MEMBER, 'Local Member'), (MEMBER2, 'Second Member'), (MEMBER3, 'Third Member'), (MEMBER4, 'Fourth Member'),
                 (MEMBER5, 'Fifth Member'), (ORGANISER, 'Sample Organiser'), (STEWARD_SHOP, 'Shop Steward'), (STEWARD_CAFE, 'Cafe Steward')]:
        a.q(f"insert into public.profiles (id, display_name) values ('{i}', '{n}')")
    for i, n in [(STUDIO, 'Sample Studio'), (SHOP, 'Sample Print Shop'), (CAFE, 'Sample Cafe')]:
        a.q(f"insert into public.spaces (id, name) values ('{i}', '{n}')")

    # ── Publish (mirror of lib/hunts/store.ts publishTrail): two stops ──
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
          insert into public.hunt_rewards (hunt_id, version_id, reward_key, title) values ('{hunt}', '{version}', 'finisher', 'Finisher stamp');
          insert into public.hunt_rewards (hunt_id, version_id, reward_key, title, stock) values ('{hunt}', '{version}', 'last-print', 'The last sample print', 1);
          update public.hunt_versions set status = 'published', content_hash = 'sample-hash', published_at = now() where id = '{version}';
          update public.hunts set current_version_id = '{version}', status = 'live', visibility = 'unlisted' where id = '{hunt}';
        """)
    publish(HUNT, VERSION, 'sample-two-stop-route', (NODE1, NODE2), (QR1, NFC2), (STUDIO, SHOP), [(SHOP, STEWARD_SHOP)])
    for run, who in [(RUN, MEMBER), (RUN2, MEMBER2), (RUN3, MEMBER3), (RUN4, MEMBER4), (RUN5, MEMBER5)]:
        a.q(f"insert into public.hunt_runs (id, hunt_id, version_id, subject_profile_id) values ('{run}', '{HUNT}', '{VERSION}', '{who}')")
    count = lambda sql: int(a.q(sql))
    state = lambda run: a.q(f"select state from public.hunt_runs where id='{run}'")
    audits = lambda run: count(f"select count(*) from public.hunt_audit where run_id='{run}' and action='run_completed'")
    # Mirror of lib/hunts/partner-store.ts respondAsSteward: the conditional update on the status it decided from.
    WITHDRAW = f"update public.hunt_partners set status='withdrawn', revoked_at=now() where hunt_id='{HUNT}' and space_id='{SHOP}' and status='accepted'"
    ACCEPT = f"update public.hunt_partners set status='accepted', accepted_by='{STEWARD_SHOP}', effective_at=now(), revoked_at=null where hunt_id='{HUNT}' and space_id='{SHOP}'"

    # ── Before the venue leaves ──
    ok('Local Member confirms stop 1 at the Studio', claim(a, MEMBER, RUN, 'stop-1', QR1, sha('m1-s1')) == 'credited')
    ok('with the partner in force, one of two stops is not a finish', finish(a, RUN) == 'not_finished' and state(RUN) == 'active')
    ok('a reward for finishing is not handed out early', grant(a, MEMBER, RUN, 'finisher', f'reward-grant:{RUN}:finisher')['result'] == 'not_eligible')
    # Second Member has both stops, and the finish write never ran (a lost connection after the credit).
    ok('Second Member confirms both stops while the Shop is a partner',
       [claim(a, MEMBER2, RUN2, 'stop-1', QR1, sha('m2-s1')), claim(a, MEMBER2, RUN2, 'stop-2', NFC2, sha('m2-s2'))] == ['credited', 'credited'])
    # Third Member has only the Shop's stop (credited by hand out of order, as staff may).
    ok('Third Member holds only the stop at the Shop', claim(a, MEMBER3, RUN3, 'stop-2', NFC2, sha('m3-s2')) == 'credited')
    ok('Fourth Member confirms stop 1', claim(a, MEMBER4, RUN4, 'stop-1', QR1, sha('m4-s1')) == 'credited')

    # ── A decision made on facts that are no longer true is refused, and writes nothing ──
    r = json.loads(a.q(finish_sql(RUN, [], [])))
    ok('a finish that read fewer credits than the run holds answers stale_progress', r['result'] == 'stale_progress' and state(RUN) == 'active', r)
    r = json.loads(a.q(finish_sql(RUN, ['stop-1'], [NFC2])))
    ok('a finish that counted the Shop out while it is still a partner answers stale_closures', r['result'] == 'stale_closures' and state(RUN) == 'active', r)
    ok('neither wrote an audit row', audits(RUN) == 0)
    r = json.loads(a.q(finish_sql(RUN2, ['stop-1'], None)))
    ok('a finish by the published rule still has its credited count checked', r['result'] == 'stale_progress' and state(RUN2) == 'active', r)

    # ── THE RACE: both of Local Member's devices are finishing while the steward withdraws the Shop ──
    def device(client):
        def go():
            seen = []
            for _ in range(400):   # each pass is one page load; the app never loops, a player reloads
                seen.append(finish(client, RUN))
                if seen[-1] in ('finished', 'already'): break
                time.sleep(0.003)
            return seen
        return go
    def steward():
        time.sleep(0.03); return c.q(WITHDRAW + ' returning status')
    out = together([device(a), device(b), steward])
    ok('race: the Shop withdrew', out[2] == 'withdrawn', out[2])
    ok('race: of the two devices one wrote the finish and the other read it as already done', sorted(o[-1] for o in out[:2]) == ['already', 'finished'], out[:2])
    ok('race: every earlier load, before the withdrawal landed, read not finished',
       all(step == 'not_finished' for o in out[:2] for step in o[:-1]) and sum(len(o) for o in out[:2]) > 2, [len(o) for o in out[:2]])
    ok('race: the run is completed once, with one audit row', (state(RUN), audits(RUN)) == ('completed', 1))
    stamp = a.q(f"select completed_at from public.hunt_runs where id='{RUN}'")
    r = json.loads(b.q(finish_sql(RUN, ['stop-1'], [NFC2])))
    ok('a later call reads already and keeps the first finish time',
       r['result'] == 'already' and a.q(f"select completed_at from public.hunt_runs where id='{RUN}'") == stamp and audits(RUN) == 1, r)

    # ── The reward for finishing: two devices at once, then again with other keys ──
    k = f'reward-grant:{RUN}:finisher'    # the key lib/hunts/finale-store.ts grantRunReward sends
    r = [json.loads(x) for x in together([lambda: a.q(grant_sql(MEMBER, RUN, 'finisher', k)), lambda: b.q(grant_sql(MEMBER, RUN, 'finisher', k))])]
    ok('reward: a double tap grants once and replays once',
       sorted(x['result'] for x in r) == ['granted', 'granted'] and sorted(bool(x.get('replayed')) for x in r) == [False, True], r)
    r = [json.loads(x) for x in together([lambda: a.q(grant_sql(MEMBER, RUN, 'finisher', sha('dev-a'))), lambda: b.q(grant_sql(MEMBER, RUN, 'finisher', sha('dev-b')))])]
    ok('reward: two more devices with their own keys both read already granted', [x['result'] for x in r] == ['already_granted'] * 2, r)
    ok('reward: one grant row, one count, one outbox event',
       (count(f"select count(*) from public.hunt_reward_grants where run_id='{RUN}'"),
        count(f"select granted_count from public.hunt_rewards where hunt_id='{HUNT}' and reward_key='finisher'"),
        count(f"select count(*) from public.hunt_outbox where event_type='reward.granted' and aggregate_id='{RUN}'")) == (1, 1, 1))

    # ── After the venue left ──
    ok("the Shop's stop takes no new visit", claim(a, MEMBER4, RUN4, 'stop-2', NFC2, sha('m4-s2')) == 'venue_not_active')
    ok('Second Member, who confirmed both stops before the Shop left, keeps both and finishes',
       (finish(a, RUN2), count(f"select count(*) from public.hunt_progress where run_id='{RUN2}' and disposition='credited'"), audits(RUN2)) == ('finished', 2, 1))
    ok('Third Member keeps the credit earned at the Shop, and it still counts',
       count(f"select count(*) from public.hunt_progress where run_id='{RUN3}' and mission_key='stop-2' and disposition='credited'") == 1
       and finish(a, RUN3) == 'finished' and state(RUN3) == 'completed')
    ok('Fifth Member, with no stop yet, is not finished by the withdrawal', finish(a, RUN5) == 'not_finished' and state(RUN5) == 'active')

    # Weak signal after the withdrawal: the same confirm sent twice at once, then the finish from both devices.
    k5 = sha('m5-s1')
    r = [json.loads(x) for x in together([lambda: a.q(claim_sql(MEMBER5, RUN5, 'stop-1', QR1, k5)), lambda: b.q(claim_sql(MEMBER5, RUN5, 'stop-1', QR1, k5))])]
    ok('weak signal: one confirm sent twice at once is credited once and replayed once',
       sorted(x['result'] for x in r) == ['credited', 'credited'] and sorted(bool(x.get('replayed')) for x in r) == [False, True]
       and count(f"select count(*) from public.hunt_progress where run_id='{RUN5}'") == 1, r)
    r = together([lambda: finish(a, RUN5), lambda: finish(b, RUN5)])
    ok('weak signal: both devices then finish the shortened route, once', sorted(r) == ['already', 'finished'] and audits(RUN5) == 1, r)

    # The last unit of a prize: two players who finished on the shortened route, at one moment.
    r = [json.loads(x) for x in together([lambda: a.q(grant_sql(MEMBER, RUN, 'last-print', f'reward-grant:{RUN}:last-print')),
                                          lambda: b.q(grant_sql(MEMBER5, RUN5, 'last-print', f'reward-grant:{RUN5}:last-print'))])]
    ok('one prize, two finishers of the shortened route: one granted, one sold out', sorted(x['result'] for x in r) == ['granted', 'sold_out'], r)

    # ── THE LOCK: a finish waits for a venue change in flight, then reads the change ──
    # Fourth Member's device decided "finished" while the Shop was withdrawn. The steward is accepting a
    # new invite at that moment (not yet committed). The finish must wait, then refuse the stale decision.
    credited, closed = facts(a, RUN4)
    ok('Fourth Member reads one stop and the Shop counted out', (credited, closed, decide(credited, closed)) == (['stop-1'], [NFC2], 'finished'))
    c.q('begin'); c.q(ACCEPT)
    box = {}
    t = threading.Thread(target=lambda: box.update(r=json.loads(a.q(finish_sql(RUN4, credited, closed)))))
    t.start(); time.sleep(0.5)
    ok('lock: the finish waits while the venue change is not committed',
       t.is_alive() and b.q(f"select state from public.hunt_runs where id='{RUN4}'") == 'active')   # read on another client: `a` is waiting
    c.q('commit'); t.join()
    ok('lock: once the Shop is a partner again the stale finish is refused, and nothing is written',
       box['r']['result'] == 'stale_closures' and state(RUN4) == 'active' and audits(RUN4) == 0, box)
    ok('with the Shop back, one of two stops is again not a finish', finish(a, RUN4) == 'not_finished')
    # The other way round: the withdrawal is in flight. The device reads the committed state (a partner).
    c.q('begin'); c.q(WITHDRAW)
    ok('lock: a withdrawal that is not committed finishes nothing', finish(b, RUN4) == 'not_finished' and state(RUN4) == 'active')
    c.q('commit')
    ok('once it is committed, the next load finishes Fourth Member', finish(b, RUN4) == 'finished' and audits(RUN4) == 1)

    # ── A run or a Hunt that is not running ──
    a.q(f"insert into public.hunt_runs (id, hunt_id, version_id, subject_profile_id, attempt_no, state) values ('{RUN_GONE}', '{HUNT}', '{VERSION}', '{MEMBER5}', 2, 'withdrawn')")
    ok('a run the player left is never finished', json.loads(a.q(finish_sql(RUN_GONE, [], [NFC2])))['result'] == 'run_not_active')
    ok('an unknown run answers run_not_found', json.loads(a.q(finish_sql(uid(99), [], [])))['result'] == 'run_not_found')
    a.q("select public.hunt_run_finish(null, 0, '{}'::uuid[])", expect='22023')
    ok('a call with no run is an error', True)

    # ── A Trail with no stop left: both stops at partners, both withdraw ──
    publish(HUNT_B, VERSION_B, 'sample-partner-only-route', (NODE3, NODE4), (B1, B2), (SHOP, CAFE), [(SHOP, STEWARD_SHOP), (CAFE, STEWARD_CAFE)])
    a.q(f"insert into public.hunt_runs (id, hunt_id, version_id, subject_profile_id) values ('{RUN_B}', '{HUNT_B}', '{VERSION_B}', '{MEMBER}')")
    stops_b = {'stop-1': B1, 'stop-2': B2}
    ok('second route: Local Member confirms stop 1 at the Shop', claim(a, MEMBER, RUN_B, 'stop-1', B1, sha('b-s1')) == 'credited')
    a.q(f"update public.hunt_partners set status='withdrawn', revoked_at=now() where hunt_id='{HUNT_B}'")
    ok('no stop left: the route reads ended, not finished, and nothing is written',
       (finish(a, RUN_B, VERSION_B, stops_b), state(RUN_B), audits(RUN_B)) == ('ended', 'active', 0))
    ok('no stop left: neither stop takes a visit',
       [claim(a, MEMBER, RUN_B, 'stop-2', B2, sha('b-s2')), claim(b, MEMBER2, RUN_B, 'stop-1', B1, sha('b-s1-other'))] == ['venue_not_active', 'run_not_found'])
    ok('no stop left: the credit already earned stays', count(f"select count(*) from public.hunt_progress where run_id='{RUN_B}' and disposition='credited'") == 1)
    ok('no stop left: no reward for finishing', grant(a, MEMBER, RUN_B, 'finisher', f'reward-grant:{RUN_B}:finisher')['result'] == 'not_eligible')
    ok('the first route is untouched by the second: its five runs stay finished',
       count(f"select count(*) from public.hunt_runs where hunt_id='{HUNT}' and state='completed'") == 5)

    a.q(f"update public.hunts set status='ended' where id='{HUNT_B}'")
    ok('an ended Hunt finishes no run', json.loads(a.q(finish_sql(RUN_B, ['stop-1'], [B1, B2])))['result'] == 'hunt_not_live' and state(RUN_B) == 'active')

    # ── No browser role can call it ──
    a.q("grant usage on schema public to authenticated, anon")
    for role in ('authenticated', 'anon'):
        x = db.client(); x.q(f"set role {role}; set request.jwt.claim.sub = '{MEMBER}'; set request.jwt.claim.role = '{role}'")
        x.q(finish_sql(RUN_B, ['stop-1'], [B1, B2]), expect='42501')
        ok(f'{role}: cannot call hunt_run_finish', True)

print(f'\n{passed} checks passed on real PostgreSQL (simulated devices; no physical QR, NFC or print).')
