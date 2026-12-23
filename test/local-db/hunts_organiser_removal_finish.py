#!/usr/bin/env python3
"""Hunts on real PostgreSQL 17: the ORGANISER ends a partner venue the published rule needed, while a
member is finishing. The Trail stays finishable on the stops that are left, a reward that names the
closed stop goes only to members who confirmed it, and ending the last stop ends the Trail cleanly.
Run: PGFIX_DIR=<path-b>/bin python3 test/local-db/hunts_organiser_removal_finish.py

SIMULATION, not a physical check: no printed code, NFC tag or phone. Each phone and each organiser
browser is SIMULATED as an independent database client.

What runs for real: the repo's own Hunt migrations with 20270402120000 and 20270402120100 on top, and
the locks inside them. What is mirrored: the app's reads and decisions. `facts()` repeats the reads of
lib/hunts/run-finish.ts; `decide()` is the answer lib/hunts/graph gives for THESE routes (every stop is
needed; a stop that left and holds no credit is counted out; no stop left means ended), which is proven
in lib/hunts/graph/withdrawn.test.ts and not re-proven here. END is the one conditional update
lib/hunts/partner-store.ts `revokePartner` makes after the organiser confirmed; the confirmation itself
(which stops close, whether the Trail can be finished, which rewards go out of reach) is proven in
lib/hunts/passport.test.ts and lib/hunts/partner-removal.test.ts."""
import hashlib, json, os, sys, threading, time
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
MEMBER, MEMBER2, MEMBER3, MEMBER4 = (uid(n) for n in range(1, 5))   # Local Member and three more invented players
ORGANISER, SECOND_ORGANISER, STEWARD_SHOP, STEWARD_CAFE = uid(6), uid(7), uid(8), uid(9)
STUDIO, SHOP, CAFE = uid(11), uid(12), uid(13)     # Sample Studio runs the route; Sample Print Shop and Sample Cafe are partners
HUNT, VERSION, HUNT_B, VERSION_B = uid(21), uid(22), uid(23), uid(24)
P1, P2, P3, B1 = uid(41), uid(42), uid(43), uid(44)
RUN, RUN2, RUN3, RUN4, RUN_B, RUN_B2 = (uid(n) for n in range(51, 57))
STOPS = {'stop-1': P1, 'stop-2': P2, 'stop-3': P3}
sha = lambda s: hashlib.sha256(s.encode()).hexdigest()

passed = 0
def ok(name, cond, got=None):
    global passed
    if not cond: raise AssertionError(f'{name}: {got}')
    passed += 1; print('ok ', name)

# spaces.status as the base schema has it (20260619000000_spaces_tenancy.sql): text with a check.
STUBS = """
create table public.profiles (id uuid primary key, handle text, display_name text);
create table public.spaces (id uuid primary key, slug text, name text, owner_profile_id uuid,
  status text not null default 'active' check (status in ('active', 'suspended', 'archived')));
create table public.nodes (id uuid primary key default gen_random_uuid());
"""
SCHEMA = ['hunts_schema', 'hunt_runs', 'hunt_outbox', 'hunt_claim_apply', 'hunt_staff_review', 'hunt_rewards',
          'hunt_reward_redeem', 'hunt_claim_progress_guard', 'hunt_claim_hold', 'hunt_partner_state',
          'hunt_teams_editions', 'hunt_edition_grace', 'hunt_claim_choice_group', 'hunt_finished_keeps_collecting',
          'hunt_reward_finale_seat', 'hunt_run_finish', 'hunt_inactive_space_closes_stops']

def together(jobs):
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
def grant(c, actor, run, reward):
    return json.loads(c.q(f"select public.hunt_reward_grant('{actor}','{run}','{reward}','reward-grant:{run}:{reward}','{sha(json.dumps([actor, run, reward]))}')::text"))['result']

# Mirror of lib/hunts/closures.ts `closedPlacements` (partner rows and Space status) over the rows run-finish.ts reads.
CLOSED = """select coalesce(string_agg(distinct mp.placement_id::text, ',' order by mp.placement_id::text), '')
  from public.hunt_mission_placements mp join public.hunt_placements p on p.id = mp.placement_id
 where mp.version_id = '{version}'
   and (p.revoked_at is not null
        or exists (select 1 from public.hunt_partners hp where hp.hunt_id = mp.hunt_id and hp.space_id = mp.venue_space_id
          and not (hp.status = 'accepted' and hp.effective_at is not null and hp.effective_at <= now() and (hp.revoked_at is null or hp.revoked_at > now())))
        or exists (select 1 from public.spaces s where s.id = mp.venue_space_id and s.status <> 'active'))"""
def facts(c, run, version):
    credited = sorted(r[0] for r in c.rows(f"select mission_key from public.hunt_progress where run_id='{run}' and disposition='credited'"))
    closed = [x for x in (c.q(CLOSED.format(version=version)) or '').split(',') if x]
    return credited, closed
def decide(credited, closed, stops):
    """Mirror of lib/hunts/graph for a route where every stop is needed: (verdict, rests on a closure)."""
    if all(m in credited for m in stops): return 'finished', False           # the published rule
    if all(p in closed for p in stops.values()): return 'ended', False       # no stop left to visit
    gone = [m for m, p in stops.items() if p in closed and m not in credited]
    if gone and credited and all(m in credited for m in stops if m not in gone): return 'finished', True
    return 'not_finished', False
def finish_sql(run, credited, closed):
    said = 'null' if closed is None else f"'{{{','.join(closed)}}}'::uuid[]"
    return f"select public.hunt_run_finish('{run}', {len(credited)}, {said})::text"
def finish(c, run, version=VERSION, stops=STOPS):
    """Mirror of lib/hunts/run-finish.ts finishRunIfDone: at most two attempts, never a loop."""
    for _ in range(2):
        credited, closed = facts(c, run, version)
        verdict, on_closure = decide(credited, closed, stops)
        if verdict != 'finished': return verdict
        r = json.loads(c.q(finish_sql(run, credited, closed if on_closure else None)))['result']
        if r not in ('stale_progress', 'stale_closures'): return r
    return 'stale'

with pgfix.database() as db:
    a, b, c, e = db.client(), db.client(), db.client(), db.client()   # two of a member's devices, the organiser's browser, a second organiser tab
    a.q(STUBS)
    for s in SCHEMA: db.migration(a, s, ROOT)

    for i, n in [(MEMBER, 'Local Member'), (MEMBER2, 'Second Member'), (MEMBER3, 'Third Member'), (MEMBER4, 'Fourth Member'),
                 (ORGANISER, 'Sample Organiser'), (SECOND_ORGANISER, 'Second Organiser'), (STEWARD_SHOP, 'Shop Steward'), (STEWARD_CAFE, 'Cafe Steward')]:
        a.q(f"insert into public.profiles (id, display_name) values ('{i}', '{n}')")
    for i, n in [(STUDIO, 'Sample Studio'), (SHOP, 'Sample Print Shop'), (CAFE, 'Sample Cafe')]:
        a.q(f"insert into public.spaces (id, name) values ('{i}', '{n}')")

    def publish(hunt, version, slug, stops, partners):
        """Mirror of lib/hunts/store.ts publishTrail. `stops` is [(mission key, placement id, venue Space)]."""
        a.q(f"""insert into public.hunts (id, slug, visibility, owner_space_id, status, created_by) values ('{hunt}', '{slug}', 'private', '{STUDIO}', 'draft', '{ORGANISER}');
                insert into public.hunt_versions (id, hunt_id, version_no, status) values ('{version}', '{hunt}', 1, 'draft');""")
        for space, steward in partners:
            a.q(f"""insert into public.hunt_partners (hunt_id, space_id, status, invited_by, invitee_profile_id, accepted_by, effective_at, terms_version, permitted_roles)
                    values ('{hunt}', '{space}', 'accepted', '{ORGANISER}', '{steward}', '{steward}', now() - interval '1 hour', 'sample-terms', '{{operator}}')""")
        for n, (key, placement, venue) in enumerate(stops, 1):
            node = a.q(f"insert into public.hunt_nodes (hunt_id, custodian_space_id) values ('{hunt}', '{STUDIO}') returning id")
            a.q(f"""insert into public.hunt_missions (version_id, hunt_id, mission_key, title) values ('{version}', '{hunt}', '{key}', 'Stop {n}');
                    insert into public.hunt_placements (id, hunt_id, hunt_node_id, slug, medium) values ('{placement}', '{hunt}', '{node}', '{slug}-{n:02d}', 'qr');
                    insert into public.hunt_mission_placements (version_id, hunt_id, mission_key, placement_id, venue_space_id) values ('{version}', '{hunt}', '{key}', '{placement}', '{venue}');""")
        a.q(f"""insert into public.hunt_rewards (hunt_id, version_id, reward_key, title) values ('{hunt}', '{version}', 'finisher', 'Finisher stamp');
                update public.hunt_versions set status = 'published', content_hash = 'sample-hash', published_at = now() where id = '{version}';
                update public.hunts set current_version_id = '{version}', status = 'live', visibility = 'unlisted' where id = '{hunt}';""")
    publish(HUNT, VERSION, 'sample-three-stop-route', [('stop-1', P1, STUDIO), ('stop-2', P2, SHOP), ('stop-3', P3, CAFE)], [(SHOP, STEWARD_SHOP), (CAFE, STEWARD_CAFE)])
    # A reward that names the Shop's stop (lib/hunts/rewards.ts eligibilityJson).
    a.q(f"""insert into public.hunt_rewards (hunt_id, version_id, reward_key, title, eligibility) values ('{HUNT}', '{VERSION}', 'poster', 'Print Shop poster', '{{"missions":["stop-2"]}}')""")
    for run, who in [(RUN, MEMBER), (RUN2, MEMBER2), (RUN3, MEMBER3), (RUN4, MEMBER4)]:
        a.q(f"insert into public.hunt_runs (id, hunt_id, version_id, subject_profile_id) values ('{run}', '{HUNT}', '{VERSION}', '{who}')")
    count = lambda sql: int(a.q(sql))
    state = lambda run: a.q(f"select state from public.hunt_runs where id='{run}'")
    audits = lambda run: count(f"select count(*) from public.hunt_audit where run_id='{run}' and action='run_completed'")
    credits = lambda run: count(f"select count(*) from public.hunt_progress where run_id='{run}' and disposition='credited'")
    # lib/hunts/partner-store.ts revokePartner: one conditional update on the status it decided from ('suspended' = ended by the organiser).
    END = lambda hunt, space: f"update public.hunt_partners set status='suspended', revoked_at=now() where hunt_id='{hunt}' and space_id='{space}' and status='accepted' returning space_id"

    # ── Before the organiser ends the Shop ──
    ok('Local Member confirms the Studio and the Cafe, and still needs the Shop',
       [claim(a, MEMBER, RUN, 'stop-1', P1, sha('m1-1')), claim(a, MEMBER, RUN, 'stop-3', P3, sha('m1-3'))] == ['credited', 'credited'])
    ok('two of three stops is not a finish while the Shop is a partner', finish(a, RUN) == 'not_finished' and state(RUN) == 'active')
    ok('Second Member confirms all three stops; the finish write has not run yet',
       [claim(a, MEMBER2, RUN2, k, p, sha('m2-' + k)) for k, p in STOPS.items()] == ['credited'] * 3 and state(RUN2) == 'active')
    ok('Third Member confirms only the Shop', claim(a, MEMBER3, RUN3, 'stop-2', P2, sha('m3-2')) == 'credited')
    ok('the reward that names the Shop is not open to a member who has not been there', grant(a, MEMBER, RUN, 'poster') == 'not_eligible')

    # ── THE LOCK, finish first: Second Member's finish is in flight when the organiser ends the Shop ──
    a.q('begin')
    r = json.loads(a.q(finish_sql(RUN2, ['stop-1', 'stop-2', 'stop-3'], None)))
    box = {}
    t = threading.Thread(target=lambda: box.update(r=c.q(END(HUNT, SHOP))))
    t.start(); time.sleep(0.5)
    ok('lock: the organiser\'s end waits while a finish on that Hunt is not committed',
       r['result'] == 'finished' and t.is_alive() and b.q(f"select status from public.hunt_partners where hunt_id='{HUNT}' and space_id='{SHOP}'") == 'accepted')
    a.q('commit'); t.join()
    ok('lock: the member finished on the route as it was, then the Shop was ended', (state(RUN2), audits(RUN2), box['r']) == ('completed', 1, SHOP), box)
    # Put the Shop back for the race below (a new invite the steward accepted).
    a.q(f"update public.hunt_partners set status='accepted', effective_at=now() - interval '1 minute', revoked_at=null where hunt_id='{HUNT}' and space_id='{SHOP}'")
    ok('with the Shop back, Local Member is again one stop short', finish(a, RUN) == 'not_finished' and state(RUN) == 'active')

    # ── THE RACE: both of Local Member's devices are finishing while two organiser tabs end the Shop ──
    def device(client):
        def go():
            seen = []
            for _ in range(400):   # each pass is one page load; the app never loops, a player reloads
                seen.append(finish(client, RUN))
                if seen[-1] in ('finished', 'already'): break
                time.sleep(0.003)
            return seen
        return go
    def organiser(client):
        def go():
            time.sleep(0.03); return client.q(END(HUNT, SHOP))
        return go
    out = together([device(a), device(b), organiser(c), organiser(e)])
    ok('race: of two organiser tabs ending the Shop at once, one write landed and the other changed nothing',
       sorted(x or '' for x in out[2:]) == ['', SHOP], out[2:])
    ok('race: the Shop reads ended by the organiser', a.q(f"select status from public.hunt_partners where hunt_id='{HUNT}' and space_id='{SHOP}'") == 'suspended')
    ok('race: one device wrote the finish on the stops that are left, the other read it as done', sorted(o[-1] for o in out[:2]) == ['already', 'finished'], out[:2])
    ok('race: every load before the end landed read not finished', all(s == 'not_finished' for o in out[:2] for s in o[:-1]) and sum(len(o) for o in out[:2]) > 2, [len(o) for o in out[:2]])
    ok('race: the run is completed once, with one audit row, on two credits', (state(RUN), audits(RUN), credits(RUN)) == ('completed', 1, 2))

    # ── After the organiser ended the Shop ──
    ok("the Shop's stop takes no new visit", claim(a, MEMBER4, RUN4, 'stop-2', P2, sha('m4-2')) == 'venue_not_active')
    ok('Third Member keeps the credit earned at the Shop', credits(RUN3) == 1)
    ok('the reward that names the Shop goes to the member who confirmed it before it closed', grant(a, MEMBER3, RUN3, 'poster') == 'granted')
    ok('and not to a member who finished on the shortened route without it',
       (state(RUN), grant(a, MEMBER, RUN, 'poster'), grant(a, MEMBER, RUN, 'finisher')) == ('completed', 'not_eligible', 'granted'))
    ok('Fourth Member, with no stop yet, is not finished by the removal', finish(a, RUN4) == 'not_finished' and state(RUN4) == 'active')
    ok('Fourth Member finishes on the two stops that are left, once',
       [claim(a, MEMBER4, RUN4, 'stop-1', P1, sha('m4-1')), claim(b, MEMBER4, RUN4, 'stop-3', P3, sha('m4-3'))] == ['credited', 'credited']
       and sorted(together([lambda: finish(a, RUN4), lambda: finish(b, RUN4)])) == ['already', 'finished'] and audits(RUN4) == 1)
    ok('a stale decision is refused: a finish that still counts the Shop as open after it was ended, and one that counts the Cafe out',
       [json.loads(a.q(finish_sql(RUN3, ['stop-2'], x)))['result'] for x in ([], [P2, P3])] == ['stale_closures', 'stale_closures'] and state(RUN3) == 'active')

    # ── Ending the LAST stop: a one-stop Trail at the Cafe ──
    publish(HUNT_B, VERSION_B, 'sample-one-stop-route', [('stop-1', B1, CAFE)], [(CAFE, STEWARD_CAFE)])
    stops_b = {'stop-1': B1}
    a.q(f"insert into public.hunt_runs (id, hunt_id, version_id, subject_profile_id) values ('{RUN_B}', '{HUNT_B}', '{VERSION_B}', '{MEMBER}'), ('{RUN_B2}', '{HUNT_B}', '{VERSION_B}', '{MEMBER2}')")
    ok('one-stop Trail: Second Member confirms the only stop before it closes', claim(a, MEMBER2, RUN_B2, 'stop-1', B1, sha('b2-1')) == 'credited')
    ok('the organiser ends the Cafe on this Trail only', c.q(END(HUNT_B, CAFE)) == CAFE
       and a.q(f"select status from public.hunt_partners where hunt_id='{HUNT}' and space_id='{CAFE}'") == 'accepted')
    ok('ended: Local Member, with no stop, reads ended and is not finished by default',
       (finish(a, RUN_B, VERSION_B, stops_b), state(RUN_B), audits(RUN_B)) == ('ended', 'active', 0))
    ok('ended: the stop takes no visit and nothing is written', claim(a, MEMBER, RUN_B, 'stop-1', B1, sha('b1-1')) == 'venue_not_active' and credits(RUN_B) == 0)
    ok('ended: no reward for finishing goes to a member who did not finish', grant(a, MEMBER, RUN_B, 'finisher') == 'not_eligible')
    ok('ended: Second Member, who held every stop the Trail asks for, keeps it and still finishes once',
       (credits(RUN_B2), finish(a, RUN_B2, VERSION_B, stops_b), finish(b, RUN_B2, VERSION_B, stops_b), audits(RUN_B2)) == (1, 'finished', 'already', 1))
    ok('ended: the Hunt row is untouched (still live), so a venue invited back reopens it',
       a.q(f"select status from public.hunts where id='{HUNT_B}'") == 'live')
    a.q(f"update public.hunt_partners set status='accepted', effective_at=now() - interval '1 minute', revoked_at=null where hunt_id='{HUNT_B}' and space_id='{CAFE}'")
    ok('ended, then the Cafe accepts a new invite: the stop takes a visit again and Local Member finishes',
       (claim(a, MEMBER, RUN_B, 'stop-1', B1, sha('b1-1-again')), finish(a, RUN_B, VERSION_B, stops_b), audits(RUN_B)) == ('credited', 'finished', 1))
    ok('the three-stop Trail is untouched by the one-stop Trail', count(f"select count(*) from public.hunt_runs where hunt_id='{HUNT}' and state='completed'") == 3)

    # ── No browser role can end a partner or read the partner rows ──
    a.q("grant usage on schema public to authenticated, anon")
    for role in ('authenticated', 'anon'):
        x = db.client(); x.q(f"set role {role}; set request.jwt.claim.sub = '{SECOND_ORGANISER}'; set request.jwt.claim.role = '{role}'")
        x.q(END(HUNT, CAFE), expect='42501')
        x.q("select count(*) from public.hunt_partners", expect='42501')
        ok(f'{role}: cannot end a partner or read partner rows', True)
    ok('after the refused attempts the Cafe is still a partner of the three-stop Trail',
       a.q(f"select status from public.hunt_partners where hunt_id='{HUNT}' and space_id='{CAFE}'") == 'accepted')

print(f'\n{passed} checks passed on real PostgreSQL (simulated devices; no physical QR, NFC or print).')
