#!/usr/bin/env python3
"""Hunts on real PostgreSQL 17: a free two-stop route across two Spaces, played to the end.
Run: PGFIX_DIR=<path-b>/bin python3 test/local-db/hunts_two_space_route.py

SIMULATION, not a physical check: no printed code, camera, NFC tag or phone is involved. Each phone and
each staff terminal is SIMULATED as an independent database client. A QR scan, an NFC tap and the typed
fallback code differ here only in what the app sends for them: the scan and the tap post the landing's
token (key = sha256 of the token), the typed code posts key = sha256("play:<player>:<run>:<placement>")
(app/(main)/hunts/p/[code]/route.ts, app/(main)/hunts/[slug]/play/actions.ts). All three carry the same
evidence, `node:<placement>` (lib/hunts/claim-guard.ts). "Weak signal" is a request sent again with the
same key; "offline replay" is the same request arriving from two clients at one moment.

The functions under test are the repo's own migration files, loaded over minimal stub tables. The rows a
publish, an invite and a withdrawal write are inserted the way lib/hunts/store.ts and
lib/hunts/partner-store.ts write them ("mirror")."""
import hashlib, json, os, sys, threading
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
MEMBER, MEMBER2, MEMBER3 = uid(1), uid(2), uid(3)   # Local Member and two more invented players
ORGANISER, STAFF_STUDIO, STAFF_SHOP = uid(4), uid(5), uid(6)
STUDIO, SHOP, OUTSIDER = uid(11), uid(12), uid(13)  # Sample Studio runs the route; Sample Print Shop is the partner
HUNT, VERSION, OTHER_HUNT, OTHER_VERSION = uid(21), uid(22), uid(23), uid(24)
NODE1, NODE2, NODE3 = uid(31), uid(32), uid(33)
QR1, NFC2, FOREIGN = uid(41), uid(42), uid(43)      # stop 1 is a QR code at the Studio, stop 2 an NFC tag at the Shop
RUN, RUN2, RUN3, RUN_EXPIRED = uid(51), uid(52), uid(53), uid(54)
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

def race(calls):
    """Run one (client, sql) per thread at the same moment; return each first cell."""
    out = [None] * len(calls); gate = threading.Barrier(len(calls))
    def run(i):
        c, sql = calls[i]; gate.wait(); out[i] = c.q(sql)
    ts = [threading.Thread(target=run, args=(i,)) for i in range(len(calls))]
    [t.start() for t in ts]; [t.join() for t in ts]
    return out

def claim_sql(actor, run, mission, placement, key, expected='null'):
    evidence = f'node:{placement}'
    request = sha(json.dumps([actor, run, mission, placement, evidence, 'signed_node']))
    return (f"select public.hunt_claim_apply('{actor}','{run}','{mission}','{placement}','{evidence}','signed_node',"
            f"'{key}','{request}',{expected})::text")
scan_key = lambda who, placement, n=1: sha(f'token:{who}:{placement}:{n}')       # stands in for sha256(landing token)
typed_key = lambda who, run, placement: sha(f'play:{who}:{run}:{placement}')     # the typed fallback's key
def claim(c, *a, **k): return json.loads(c.q(claim_sql(*a, **k)))

def grant_sql(actor, run, reward, key):
    return (f"select public.hunt_reward_grant('{actor}','{run}','{reward}','{key}',"
            f"'{sha(json.dumps([actor, run, reward]))}')::text")
def redeem_sql(staff, grant, venue, key):
    return (f"select public.hunt_reward_redeem('{staff}','{grant}','{venue}','{key}',"
            f"'{sha(json.dumps(['redeem', staff, grant, venue]))}')::text")

with pgfix.database() as db:
    a, b = db.client(), db.client()   # two phones, or two staff terminals
    a.q(STUBS)
    for s in SCHEMA: db.migration(a, s, ROOT)

    for i, name in [(MEMBER, 'Local Member'), (MEMBER2, 'Second Member'), (MEMBER3, 'Third Member'),
                    (ORGANISER, 'Sample Organiser'), (STAFF_STUDIO, 'Studio Staff'), (STAFF_SHOP, 'Shop Staff')]:
        a.q(f"insert into public.profiles (id, display_name) values ('{i}', '{name}')")
    for i, name in [(STUDIO, 'Sample Studio'), (SHOP, 'Sample Print Shop'), (OUTSIDER, 'Sample Outsider')]:
        a.q(f"insert into public.spaces (id, name) values ('{i}', '{name}')")

    # ── Publish (mirror of lib/hunts/store.ts publishTrail): a free route, two stops, two Spaces ──
    a.q(f"""
      insert into public.hunts (id, slug, visibility, owner_space_id, status, created_by) values ('{HUNT}', 'sample-two-stop-route', 'private', '{STUDIO}', 'draft', '{ORGANISER}');
      insert into public.hunt_versions (id, hunt_id, version_no, status, policy) values ('{VERSION}', '{HUNT}', 1, 'draft', '{{"trail":{{"title":"Sample two-stop route"}}}}');
      insert into public.hunt_missions (version_id, hunt_id, mission_key, title) values
        ('{VERSION}', '{HUNT}', 'stop-1', 'Sample Studio'), ('{VERSION}', '{HUNT}', 'stop-2', 'Sample Print Shop');
      insert into public.hunt_nodes (id, hunt_id, custodian_space_id) values ('{NODE1}', '{HUNT}', '{STUDIO}'), ('{NODE2}', '{HUNT}', '{STUDIO}');
      insert into public.hunt_placements (id, hunt_id, hunt_node_id, slug, medium) values
        ('{QR1}', '{HUNT}', '{NODE1}', 'sample-qr-01', 'qr'), ('{NFC2}', '{HUNT}', '{NODE2}', 'sample-nfc-02', 'nfc');
      insert into public.hunt_partners (hunt_id, space_id, status, invited_by, invitee_profile_id, accepted_by, effective_at, terms_version, permitted_roles)
        values ('{HUNT}', '{SHOP}', 'accepted', '{ORGANISER}', '{STAFF_SHOP}', '{STAFF_SHOP}', now() - interval '1 hour', 'sample-terms', '{{operator}}');
      insert into public.hunt_mission_placements (version_id, hunt_id, mission_key, placement_id, venue_space_id) values
        ('{VERSION}', '{HUNT}', 'stop-1', '{QR1}', '{STUDIO}'), ('{VERSION}', '{HUNT}', 'stop-2', '{NFC2}', '{SHOP}');
      insert into public.hunt_rewards (hunt_id, version_id, reward_key, title, eligibility) values
        ('{HUNT}', '{VERSION}', 'local-pass', 'Local Pass stamp reward', '{{"missions":["stop-1","stop-2"]}}');
      insert into public.hunt_rewards (hunt_id, version_id, reward_key, title, eligibility, stock) values
        ('{HUNT}', '{VERSION}', 'last-print', 'The last sample print', '{{"missions":["stop-1","stop-2"]}}', 1);
      update public.hunt_versions set status = 'published', content_hash = 'sample-hash', published_at = now() where id = '{VERSION}';
      update public.hunts set current_version_id = '{VERSION}', status = 'live', visibility = 'unlisted' where id = '{HUNT}';
      insert into public.hunt_runs (id, hunt_id, version_id, subject_profile_id) values
        ('{RUN}', '{HUNT}', '{VERSION}', '{MEMBER}'), ('{RUN2}', '{HUNT}', '{VERSION}', '{MEMBER2}'), ('{RUN3}', '{HUNT}', '{VERSION}', '{MEMBER3}');
    """)
    # A second Hunt owned by another Space, with its own code: the cross-Hunt, cross-Space wall.
    a.q(f"""
      insert into public.hunts (id, slug, visibility, owner_space_id, status) values ('{OTHER_HUNT}', 'sample-other-route', 'private', '{OUTSIDER}', 'draft');
      insert into public.hunt_versions (id, hunt_id, version_no, status) values ('{OTHER_VERSION}', '{OTHER_HUNT}', 1, 'draft');
      insert into public.hunt_nodes (id, hunt_id, custodian_space_id) values ('{NODE3}', '{OTHER_HUNT}', '{OUTSIDER}');
      insert into public.hunt_placements (id, hunt_id, hunt_node_id, slug, medium) values ('{FOREIGN}', '{OTHER_HUNT}', '{NODE3}', 'sample-foreign', 'qr');
    """)
    count = lambda sql: int(a.q(sql))
    progress = lambda run, m: count(f"select count(*) from public.hunt_progress where run_id='{run}' and mission_key='{m}'")

    # ── Stop 1, QR at the Studio. Weak signal: the same scan arrives twice, from two clients at once ──
    k = scan_key(MEMBER, QR1)
    r = [json.loads(x) for x in race([(a, claim_sql(MEMBER, RUN, 'stop-1', QR1, k, 0)), (b, claim_sql(MEMBER, RUN, 'stop-1', QR1, k, 0))])]
    ok('stop 1: one request sent twice at once is credited once and replayed once',
       sorted(x['result'] for x in r) == ['credited', 'credited'] and sorted(bool(x.get('replayed')) for x in r) == [False, True], r)
    ok('stop 1: one progress row, one accepted claim, one outbox event',
       (progress(RUN, 'stop-1'), count(f"select count(*) from public.hunt_claims where run_id='{RUN}'"),
        count(f"select count(*) from public.hunt_outbox where aggregate_id='{RUN}'")) == (1, 1, 1))
    r = claim(a, MEMBER, RUN, 'stop-1', QR1, k)
    ok('stop 1: a late retry with the same key replays the first answer', r['result'] == 'credited' and r.get('replayed') is True, r)
    # The printed fallback: the same stop typed in later, on the other phone. A different key, the same stop.
    r = claim(b, MEMBER, RUN, 'stop-1', QR1, typed_key(MEMBER, RUN, QR1), 1)
    ok('stop 1: the typed fallback code after a scan reads already credited', r['result'] == 'already_credited', r)
    ok('stop 1: still one credit', (progress(RUN, 'stop-1'), count(f"select revision from public.hunt_runs where id='{RUN}'")) == (1, 2))

    # ── The cross-Space wall, by direct call ──
    r = claim(a, MEMBER, RUN, 'stop-2', FOREIGN, scan_key(MEMBER, FOREIGN), 1)
    ok("another Space's code cannot credit this route", r['result'] == 'placement_not_valid', r)
    r = claim(a, MEMBER, RUN, 'stop-2', QR1, sha('wrong-stop'), 1)
    ok("stop 1's code cannot credit stop 2", r['result'] == 'placement_not_valid', r)
    r = claim(a, MEMBER2, RUN, 'stop-2', NFC2, sha('someone-elses-run'), 1)
    ok("a player cannot credit another player's run", r['result'] == 'run_not_found', r)
    ok('none of those wrote anything', (progress(RUN, 'stop-2'), count(f"select count(*) from public.hunt_claims where run_id='{RUN}'")) == (0, 1))

    # ── The partner leaves mid-route (mirror of partner-store.ts respondAsSteward 'withdraw') ──
    a.q(f"update public.hunt_partners set status='withdrawn', revoked_at=now() where hunt_id='{HUNT}' and space_id='{SHOP}' and status='accepted'")
    r = claim(a, MEMBER, RUN, 'stop-2', NFC2, scan_key(MEMBER, NFC2), 1)
    ok("withdrawn partner: its stop answers venue_not_active", r['result'] == 'venue_not_active', r)
    ok('withdrawn partner: nothing was written, and no key was spent',
       (progress(RUN, 'stop-2'), count(f"select count(*) from public.hunt_command_keys where idempotency_key='{scan_key(MEMBER, NFC2)}'")) == (0, 0))
    ok("withdrawn partner: the credit earned at the other Space stays", progress(RUN, 'stop-1') == 1)
    r = claim(b, MEMBER2, RUN2, 'stop-1', QR1, scan_key(MEMBER2, QR1), 0)
    ok("withdrawn partner: the organiser's own stop still credits a new player", r['result'] == 'credited', r)
    r = json.loads(a.q(grant_sql(MEMBER, RUN, 'local-pass', f'reward-grant:{RUN}:local-pass')))
    ok('withdrawn partner: a reward that needs the closed stop is not handed out early', r['result'] == 'not_eligible', r)

    # The organiser ends a partner (suspended) and an invite that was never answered reads the same.
    for status, extra in [('suspended', 'revoked_at=now()'), ('invited', 'revoked_at=null, effective_at=null'), ('declined', 'revoked_at=null')]:
        a.q(f"update public.hunt_partners set status='{status}', {extra} where hunt_id='{HUNT}' and space_id='{SHOP}'")
        r = claim(a, MEMBER, RUN, 'stop-2', NFC2, sha(f'try-{status}'), 1)
        ok(f'partner row {status}: the stop is refused', r['result'] == 'venue_not_active', r)
    a.q(f"update public.hunt_partners set status='accepted', effective_at=now() + interval '1 hour', revoked_at=null where hunt_id='{HUNT}' and space_id='{SHOP}'")
    r = claim(a, MEMBER, RUN, 'stop-2', NFC2, sha('try-not-yet'), 1)
    ok('partner accepted but not yet in force: the stop is refused', r['result'] == 'venue_not_active', r)

    # A new invite is accepted (mirror of invitePartner then respondAsSteward 'accept'): the stop opens again.
    a.q(f"update public.hunt_partners set status='accepted', accepted_by='{STAFF_SHOP}', effective_at=now(), revoked_at=null where hunt_id='{HUNT}' and space_id='{SHOP}'")

    # ── Stop 2, NFC at the Shop. Two devices at one moment: one taps the tag, one types the printed code ──
    r = [json.loads(x) for x in race([(a, claim_sql(MEMBER, RUN, 'stop-2', NFC2, scan_key(MEMBER, NFC2), 1)),
                                      (b, claim_sql(MEMBER, RUN, 'stop-2', NFC2, typed_key(MEMBER, RUN, NFC2), 1))])]
    ok('stop 2: a tap and a typed code at the same moment credit once; the other is told to reread',
       sorted(x['result'] for x in r) == ['credited', 'stale_progress'], r)
    # The app rereads once on stale_progress (lib/hunts/claim-store.ts) and sees the credit.
    r = claim(b, MEMBER, RUN, 'stop-2', NFC2, sha('the-reread'), 2)
    ok('stop 2: the reread reads already credited', r['result'] == 'already_credited', r)
    ok('route done: two stops, two progress rows, two accepted claims, two outbox events',
       (count(f"select count(*) from public.hunt_progress where run_id='{RUN}' and disposition='credited'"),
        count(f"select count(*) from public.hunt_claims where run_id='{RUN}' and state='accepted'"),
        count(f"select count(*) from public.hunt_outbox where aggregate_id='{RUN}' and event_type='claim.accepted'")) == (2, 2, 2))
    # Without the progress count (an older caller), the run lock and the progress key still allow one.
    r = [json.loads(x) for x in race([(a, claim_sql(MEMBER2, RUN2, 'stop-2', NFC2, scan_key(MEMBER2, NFC2))),
                                      (b, claim_sql(MEMBER2, RUN2, 'stop-2', NFC2, typed_key(MEMBER2, RUN2, NFC2)))])]
    ok('stop 2, second player, no progress count: one credited, one already credited',
       sorted(x['result'] for x in r) == ['already_credited', 'credited'] and progress(RUN2, 'stop-2') == 1, r)
    a.q(f"insert into public.hunt_progress (run_id, mission_key, hunt_id, version_id, credited_claim_id) select run_id, mission_key, hunt_id, version_id, id from public.hunt_claims where run_id='{RUN}' and mission_key='stop-1'",
        expect='23505')
    ok('a second progress row for one stop is refused by the primary key', True)

    # ── One Local Pass reward. A double tap, then two devices with different keys ──
    k = f'reward-grant:{RUN}:local-pass'   # the key lib/hunts/finale-store.ts grantRunReward sends
    r = [json.loads(x) for x in race([(a, grant_sql(MEMBER, RUN, 'local-pass', k)), (b, grant_sql(MEMBER, RUN, 'local-pass', k))])]
    ok('Local Pass: a double tap grants once and replays once',
       sorted(x['result'] for x in r) == ['granted', 'granted'] and sorted(bool(x.get('replayed')) for x in r) == [False, True], r)
    r = [json.loads(x) for x in race([(a, grant_sql(MEMBER, RUN, 'local-pass', sha('device-a'))), (b, grant_sql(MEMBER, RUN, 'local-pass', sha('device-b')))])]
    ok('Local Pass: two more devices with their own keys both read already granted', [x['result'] for x in r] == ['already_granted'] * 2, r)
    ok('Local Pass: one grant row, one count, one outbox event',
       (count(f"select count(*) from public.hunt_reward_grants where run_id='{RUN}'"),
        count(f"select granted_count from public.hunt_rewards where hunt_id='{HUNT}' and reward_key='local-pass'"),
        count(f"select count(*) from public.hunt_outbox where event_type='reward.granted' and aggregate_id='{RUN}'")) == (1, 1, 1))
    a.q(f"insert into public.hunt_reward_grants (hunt_id, reward_id, run_id, profile_id, grant_key) select hunt_id, reward_id, run_id, profile_id, 'a-second-grant' from public.hunt_reward_grants where run_id='{RUN}'",
        expect='23505')
    ok('a second grant of one reward to one run is refused by the unique key', True)

    # The last unit of a prize: two finished players at one moment.
    r = [json.loads(x) for x in race([(a, grant_sql(MEMBER, RUN, 'last-print', f'reward-grant:{RUN}:last-print')),
                                      (b, grant_sql(MEMBER2, RUN2, 'last-print', f'reward-grant:{RUN2}:last-print'))])]
    ok('one prize, two finished players: one granted, one sold out', sorted(x['result'] for x in r) == ['granted', 'sold_out'], r)
    winner, win_run = (MEMBER, RUN) if r[0]['result'] == 'granted' else (MEMBER2, RUN2)
    r = json.loads(a.q(grant_sql(winner, win_run, 'last-print', f'reward-grant:{win_run}:last-print')))
    ok('one prize: the winner retrying after a lost answer gets the same prize, not a second', r['result'] == 'granted' and r.get('replayed') is True, r)
    ok('one prize: stock 1, granted 1, one grant row',
       (count(f"select granted_count from public.hunt_rewards where reward_key='last-print'"),
        count(f"select count(*) from public.hunt_reward_grants g join public.hunt_rewards r on r.id=g.reward_id where r.reward_key='last-print'")) == (1, 1))

    # ── Handing it over: a Studio terminal and a Shop terminal read the same pass at one moment ──
    grant = a.q(f"select g.id from public.hunt_reward_grants g join public.hunt_rewards r on r.id=g.reward_id where g.run_id='{RUN}' and r.reward_key='local-pass'")
    r = [json.loads(x) for x in race([(a, redeem_sql(STAFF_STUDIO, grant, STUDIO, sha('studio-terminal'))), (b, redeem_sql(STAFF_SHOP, grant, SHOP, sha('shop-terminal')))])]
    ok('redeem: two venues at once, one hands it over and one reads already redeemed', sorted(x['result'] for x in r) == ['already_redeemed', 'redeemed'], r)
    who, where, key = (STAFF_STUDIO, STUDIO, sha('studio-terminal')) if r[0]['result'] == 'redeemed' else (STAFF_SHOP, SHOP, sha('shop-terminal'))
    r = json.loads(a.q(redeem_sql(who, grant, where, key)))
    ok('redeem: the winning terminal retrying reads its own answer again', r['result'] == 'redeemed' and r.get('replayed') is True, r)
    ok('redeem: one redeemed grant at one venue, one outbox event',
       (a.q(f"select state || ':' || (redeemed_venue_space_id = '{where}')::text from public.hunt_reward_grants where id='{grant}'"),
        count(f"select count(*) from public.hunt_outbox where event_type='reward.redeemed'")) == ('redeemed:true', 1))

    # ── Expiry ──
    last = a.q(f"select g.id from public.hunt_reward_grants g join public.hunt_rewards r on r.id=g.reward_id where r.reward_key='last-print'")
    a.q(f"update public.hunt_reward_grants set expires_at = now() - interval '1 minute' where id='{last}'")
    r = json.loads(a.q(redeem_sql(STAFF_STUDIO, last, STUDIO, sha('too-late'))))
    ok('an expired reward is not handed over', r['result'] == 'expired' and a.q(f"select state from public.hunt_reward_grants where id='{last}'") == 'expired', r)

    a.q(f"update public.hunt_missions set closes_at = now() - interval '1 minute', opens_at = now() - interval '1 day' where version_id='{VERSION}' and mission_key='stop-2'")
    r = claim(a, MEMBER3, RUN3, 'stop-2', NFC2, sha('stop-closed'))
    ok('a stop past its closing time is refused', r['result'] == 'mission_closed', r)
    a.q(f"update public.hunt_missions set closes_at = null, opens_at = null where version_id='{VERSION}' and mission_key='stop-2'")

    a.q(f"update public.hunt_placements set revoked_at = now() where id='{QR1}'")
    r = claim(a, MEMBER3, RUN3, 'stop-1', QR1, sha('pulled-sign'))
    ok('a code the organiser pulled is refused', r['result'] == 'placement_not_valid', r)
    a.q(f"update public.hunt_placements set revoked_at = null where id='{QR1}'")

    a.q(f"insert into public.hunt_runs (id, hunt_id, version_id, subject_profile_id, attempt_no, state) values ('{RUN_EXPIRED}', '{HUNT}', '{VERSION}', '{MEMBER3}', 2, 'expired')")
    r = claim(a, MEMBER3, RUN_EXPIRED, 'stop-1', QR1, sha('expired-run'))
    ok('an expired run is refused', r['result'] == 'run_not_active', r)

    a.q(f"update public.hunt_versions set ends_at = now() - interval '1 minute' where id='{VERSION}'")
    r = claim(a, MEMBER3, RUN3, 'stop-1', QR1, sha('after-the-end'))
    ok('a route past its end date is refused', r['result'] == 'outside_window', r)
    r = claim(a, MEMBER, RUN, 'stop-1', QR1, scan_key(MEMBER, QR1))
    ok('after the end date a replay of an earlier credit still reads credited', r['result'] == 'credited' and r.get('replayed') is True, r)
    a.q(f"update public.hunt_versions set ends_at = null where id='{VERSION}'")

    a.q(f"update public.hunts set status = 'ended' where id='{HUNT}'")
    r = claim(a, MEMBER3, RUN3, 'stop-1', QR1, sha('route-ended'))
    ok('an ended route takes no new stop', r['result'] == 'hunt_not_live', r)
    ok('expiry wrote nothing for the third player', count(f"select count(*) from public.hunt_claims where run_id in ('{RUN3}','{RUN_EXPIRED}')") == 0)

    # ── No browser role can write a checkpoint, assign a venue or call the commands ──
    a.q("grant usage on schema public to authenticated, anon; grant select, insert, update, delete on all tables in schema public to authenticated, anon")
    for role, who in [('authenticated', STAFF_SHOP), ('anon', '')]:
        c = db.client()
        c.q(f"set role {role}; set request.jwt.claim.sub = '{who}'; set request.jwt.claim.role = '{role}'")
        seen = (c.q('select count(*) from public.hunt_placements'), c.q('select count(*) from public.hunt_partners'),
                c.q('select count(*) from public.hunt_mission_placements'), c.q('select count(*) from public.hunt_reward_grants'))
        ok(f'{role}: reads no checkpoint, partner, binding or grant row, even with table grants', seen == ('0',) * 4, seen)
        c.q(f"update public.hunt_mission_placements set venue_space_id = '{SHOP}' where mission_key = 'stop-1'")
        c.q(f"update public.hunt_placements set revoked_at = now()")
        c.q(f"update public.hunt_partners set status = 'accepted', revoked_at = null, effective_at = now()")
        c.q(f"insert into public.hunt_mission_placements (version_id, hunt_id, mission_key, placement_id, venue_space_id) values ('{VERSION}', '{HUNT}', 'stop-1', '{NFC2}', '{SHOP}')", expect='42501')
        c.q(f"insert into public.hunt_partners (hunt_id, space_id, status) values ('{HUNT}', '{OUTSIDER}', 'accepted')", expect='42501')
        c.q(claim_sql(MEMBER3, RUN3, 'stop-1', QR1, sha(f'direct-{role}')), expect='42501')
        c.q(grant_sql(MEMBER3, RUN3, 'local-pass', sha(f'direct-grant-{role}')), expect='42501')
        c.q(redeem_sql(STAFF_SHOP, grant, SHOP, sha(f'direct-redeem-{role}')), expect='42501')
        ok(f'{role}: cannot move a stop to another venue, pull a code, reopen a partner or call a command directly',
           (a.q(f"select venue_space_id from public.hunt_mission_placements where mission_key='stop-1' and version_id='{VERSION}'"),
            count("select count(*) from public.hunt_placements where revoked_at is not null"),
            count(f"select count(*) from public.hunt_mission_placements where version_id='{VERSION}'"),
            count(f"select count(*) from public.hunt_partners where hunt_id='{HUNT}'")) == (STUDIO, 0, 2, 1))

print(f'\n{passed} checks passed on real PostgreSQL (simulated devices; no physical QR, NFC or print).')
