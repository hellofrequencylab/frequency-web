#!/usr/bin/env python3
"""Check-in & Loyalty on real PostgreSQL 17: two stations SIMULATED as two database clients.
Run: PGFIX_DIR=<path-b>/bin python3 test/local-db/checkin_admission.py
Loads the repo's own migration files over minimal stub tables. Not a physical two-device check."""
import json, os, sys, threading, time
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
HOST, COHOST, MIA, LEE, OTHER = (uid(i) for i in range(1, 6))
EV, EV2, SP, SP2 = (uid(i) for i in range(11, 15))
_n = [1000]
def new():
    _n[0] += 1
    return uid(_n[0])

passed = 0
def ok(name, cond, got=None):
    global passed
    if not cond: raise AssertionError(f'{name}: {got}')
    passed += 1; print('ok ', name)

STUBS = """
create table profiles(id uuid primary key, display_name text);
create table spaces(id uuid primary key);
create table events(id uuid primary key, is_cancelled boolean not null default false);
create table zap_config(action_type text primary key, zaps_amount int, daily_cap int, description text);
create table event_tickets(id uuid primary key, event_id uuid references events(id), buyer_profile_id uuid references profiles(id),
  guest_email text, status text not null default 'succeeded', refunded_at timestamptz, transferred_at timestamptz,
  attended_at timestamptz, attended_by uuid references profiles(id) on delete set null, created_at timestamptz not null default clock_timestamp());
create table event_rsvps(id uuid primary key, event_id uuid references events(id), profile_id uuid references profiles(id),
  guest_email text, status text not null default 'going', approval_status text not null default 'none',
  from_ticket_id uuid references event_tickets(id) on delete set null,
  attended_at timestamptz, attended_by uuid references profiles(id) on delete set null);
create function extensions.gen_random_bytes(n int) returns bytea language sql volatile
  as $$ select substr(decode(md5(random()::text) || md5(random()::text), 'hex'), 1, n) $$;
"""

def race(clients, sqls):
    """Start every statement together, one connection each, and return the replies."""
    out, gate = [None] * len(sqls), threading.Barrier(len(sqls))
    def run(i):
        gate.wait()
        try: out[i] = clients[i].q(sqls[i])
        except Exception as e: out[i] = e
    ts = [threading.Thread(target=run, args=(i,)) for i in range(len(sqls))]
    [t.start() for t in ts]; [t.join() for t in ts]
    for o in out:
        if isinstance(o, Exception): raise o
    return out

def admit(kind, seat, by=HOST, ev=EV): return f"select door_admit_seat('{ev}','{kind}','{seat}','{by}')"
def sync(scan, kind, seat, at="now()", by=COHOST, hold=None, owes='false', ev=EV):
    h = f"'{hold}'" if hold else 'null'
    return f"select door_sync_scan('{scan}','{ev}','{kind}','{seat}',{at},'{by}',{h},{owes})"
def resolve(scan, yes, by=HOST, ev=EV): return f"select door_resolve_scan('{scan}','{ev}','{by}',{str(yes).lower()})"
outcomes = lambda rs: sorted(json.loads(r)['outcome'] for r in rs)

with pgfix.database() as db:
    a, b = db.client(), db.client()
    J = lambda sql, c=a: json.loads(c.q(sql))
    a.q(STUBS)
    db.migration(a, 'space_loyalty', ROOT); db.migration(a, 'loyalty_regulars_layer', ROOT)
    db.migration(a, 'door_admits_one_person_once', ROOT); db.migration(a, 'door_admits_one_person_once', ROOT)
    ok('the migration applies twice', True)
    for p, n in ((HOST, 'Sample Host'), (COHOST, 'Sample Cohost'), (MIA, 'Mia Local'), (LEE, 'Lee Local'), (OTHER, 'Other Staff')):
        a.q(f"insert into profiles values('{p}','{n}')")
    a.q(f"insert into events(id) values('{EV}'),('{EV2}'); insert into spaces values('{SP}'),('{SP2}')")

    def ticket(owner=None, email=None, ev=EV):
        i = new(); a.q(f"insert into event_tickets(id,event_id,buyer_profile_id,guest_email) values('{i}','{ev}',{f'{owner!r}' if owner else 'null'},{f'{email!r}' if email else 'null'})"); return i
    def rsvp(owner=None, email=None, status='going', approval='none', link=None):
        i = new(); a.q(f"insert into event_rsvps(id,event_id,profile_id,guest_email,status,approval_status,from_ticket_id) values('{i}','{EV}',{f'{owner!r}' if owner else 'null'},{f'{email!r}' if email else 'null'},'{status}','{approval}',{f'{link!r}' if link else 'null'})"); return i
    seen = lambda t, i: a.q(f"select attended_at from {t} where id='{i}'")
    by = lambda t, i: a.q(f"select attended_by from {t} where id='{i}'")
    def reset(): a.q('delete from door_scans; delete from event_rsvps; delete from event_tickets')

    # ── one ticket, two stations ────────────────────────────────────────────────
    for i in range(20):
        t = ticket(email=f'guest{i}@example.test')
        r = race([a, b], [admit('ticket', t), admit('ticket', t, COHOST)])
        if outcomes(r) != ['admitted', 'duplicate']: raise AssertionError(r)
    ok('20 races: one ticket on two stations admits once', True)
    for i in range(20):
        reset(); t = ticket(MIA); rs = rsvp(MIA)
        r = race([a, b], [admit('rsvp', rs), admit('ticket', t, COHOST)])
        if outcomes(r) != ['admitted', 'duplicate']: raise AssertionError(r)
    ok("20 races: one member's RSVP pass and ticket pass admit once", True)
    ok('both rows carry the one admission, so the roster and credits see it', seen('event_rsvps', rs) == seen('event_tickets', t) != None)

    reset(); t1 = ticket(MIA); t2 = ticket(MIA); rs = rsvp(MIA, link=t1)
    J(admit('rsvp', rs))
    ok("a second ticket the member bought still admits its own person", J(admit('ticket', t2))['outcome'] == 'admitted')
    ok('and each ticket only once', J(admit('ticket', t1))['outcome'] == J(admit('ticket', t2))['outcome'] == 'duplicate')

    reset(); t = ticket(email='Dana@example.test'); rs = rsvp(email='dana@example.test')
    J(admit('rsvp', rs))
    ok('a guest pair admits once and is marked on one row, so totals do not double',
       J(admit('ticket', t))['outcome'] == 'duplicate' and seen('event_tickets', t) and not seen('event_rsvps', rs))

    # ── manual admission and scan, reversal ─────────────────────────────────────
    reset(); t = ticket(MIA); rs = rsvp(MIA)
    a.q(f"update event_rsvps set attended_at='2026-12-21 19:00Z', attended_by='{HOST}' where id='{rs}'")
    r = J(admit('ticket', t, COHOST), b)
    ok('a manual roster mark makes the later scan a duplicate', r['outcome'] == 'duplicate' and r['at'].startswith('2026-12-21T19:00'), r)
    b.q(f"update event_rsvps set attended_at=now(), attended_by='{COHOST}' where id='{rs}'")
    ok('a stale second manual mark keeps the first time and marker', seen('event_rsvps', rs).startswith('2026-12-21 19:00') and by('event_rsvps', rs) == HOST)
    other = ticket(MIA); J(admit('ticket', other))
    a.q(f"update event_rsvps set attended_at=null, attended_by=null where id='{rs}'")
    ok("undo clears this person's pair and not the friend's ticket", not seen('event_rsvps', rs) and not seen('event_tickets', t) and seen('event_tickets', other))
    ok('a fresh scan after an undo admits again', J(admit('ticket', t))['outcome'] == 'admitted')

    # ── a cancelled ticket, a cancelled event, a waiting seat ───────────────────
    reset(); t = ticket(MIA); a.q(f"update event_tickets set status='refunded', refunded_at=now() where id='{t}'")
    ok('a cancelled ticket is refused', J(admit('ticket', t)) == {'outcome': 'refused', 'reason': 'not_valid'})
    ok('a pending and a waitlisted seat are refused', J(admit('rsvp', rsvp(MIA, approval='pending')))['reason'] == 'pending' and J(admit('rsvp', rsvp(LEE, status='waitlist')))['reason'] == 'waitlist')
    reset(); t = ticket(MIA)
    b.q(f"begin; update events set is_cancelled=true where id='{EV}'")
    box = []; th = threading.Thread(target=lambda: box.append(J(admit('ticket', t)))); th.start(); time.sleep(.3)
    waiting = not box; b.q('commit'); th.join()
    ok('a scan racing an event cancellation waits, then refuses', waiting and box[0]['reason'] == 'event_cancelled' and not seen('event_tickets', t), box)
    a.q(f"update events set is_cancelled=false where id='{EV}'")

    # ── offline station, late sync ──────────────────────────────────────────────
    reset(); t = ticket(MIA); s = new()
    J(admit('ticket', t, HOST))
    r = J(sync(s, 'ticket', t, "now()-interval '20 minutes'"), b)
    ok('offline scan synced after the online one is a recorded duplicate', r['outcome'] == 'duplicate' and by('event_tickets', t) == HOST and a.q(f"select outcome from door_scans where id='{s}'") == 'duplicate')
    reset(); t = ticket(MIA)
    for i in range(20):
        reset(); t = ticket(MIA); s = new()
        r = race([a, b], [sync(s, 'ticket', t), admit('ticket', t, HOST)])
        if outcomes(r) != ['admitted', 'duplicate']: raise AssertionError(r)
    ok('20 races: a sync against a live scan admits once', True)
    reset(); t = ticket(MIA); s = new()
    r = race([a, b], [sync(s, 'ticket', t, "now()-interval '9 minutes'"), sync(s, 'ticket', t, "now()-interval '9 minutes'")])
    ok('the same scan sent twice at once is decided once with one answer', [json.loads(x)['outcome'] for x in r] == ['admitted'] * 2 and a.q('select count(*) from door_scans') == '1', r)
    ok('the admission carries the scan time, not the sync time', a.q(f"select now()-attended_at > interval '8 minutes' from event_tickets where id='{t}'") == 't')
    ok('a reused scan id for another ticket is refused', J(sync(s, 'ticket', ticket(LEE)))['outcome'] == 'conflict')
    t = ticket(LEE); J(sync(new(), 'ticket', t, "now()+interval '2 days'"))
    ok('a device clock in the future is held to now', a.q(f"select attended_at <= now() from event_tickets where id='{t}'") == 't')

    reset(); t = ticket(MIA); a.q(f"update event_tickets set status='refunded', refunded_at=now() where id='{t}'")
    r = J(sync(new(), 'ticket', t, "now()-interval '1 hour'"))
    ok('an offline scan of a since-cancelled ticket is kept for review, not admitted', r['outcome'] == 'review' and r['reason'] == 'not_valid' and len(J(f"select door_open_reviews('{EV}')")) == 1)

    reset(); t = ticket(MIA); rs = rsvp(MIA); s = new(); J(admit('ticket', t))
    a.q(f"update event_rsvps set attended_at=null, attended_by=null where id='{rs}'")
    r = J(sync(s, 'ticket', t, "now()-interval '5 minutes'"))
    ok('a scan taken before an undo cannot re-admit by syncing late', r['reason'] == 'admission_reversed' and not seen('event_tickets', t), r)
    ok('its replay gives the same answer', J(sync(s, 'ticket', t, "now()-interval '5 minutes'"))['reason'] == 'admission_reversed')
    reset(); t = ticket(MIA); a.q(f"update event_tickets set buyer_profile_id='{LEE}', transferred_at=now() where id='{t}'")
    ok("a scan taken before a transfer does not use up the new holder's ticket", J(sync(new(), 'ticket', t, "now()-interval '5 minutes'"))['reason'] == 'ticket_transferred' and not seen('event_tickets', t))
    reset(); t = rsvp(MIA)
    ok('an unpaid seat is held, not admitted', J(sync(new(), 'rsvp', t, owes='true'))['reason'] == 'owes' and not seen('event_rsvps', t))

    # ── a revoked or expired shift, and the manager's answer ────────────────────
    reset(); t = ticket(MIA); s = new()
    r = J(sync(s, 'ticket', t, "now()-interval '30 minutes'", hold='shift_revoked')); J(sync(new(), 'ticket', t, hold='shift_revoked'))
    rows = J(f"select door_open_reviews('{EV}')")
    ok('a revoked helper admits nobody; one open question names them', r['outcome'] == 'review' and not seen('event_tickets', t) and len(rows) == 1 and rows[0]['scannedBy'] == 'Sample Cohost' and rows[0]['reason'] == 'shift_revoked', rows)
    ok("another event's manager cannot see or settle it", J(f"select door_open_reviews('{EV2}')") == [] and J(resolve(s, True, OTHER, EV2))['outcome'] == 'unknown' and not seen('event_tickets', t))
    r = race([a, b], [resolve(s, True), resolve(s, True, OTHER)])
    ok('two managers settle it once', outcomes(r) == ['admitted', 'already'] and seen('event_tickets', t), r)
    reset(); t = ticket(MIA); s = new(); J(sync(s, 'ticket', t, hold='shift_expired')); a.q(f"update event_tickets set status='refunded', refunded_at=now() where id='{t}'")
    ok('a manager cannot admit a cancelled ticket, and can dismiss it', J(resolve(s, True))['reason'] == 'not_valid' and J(resolve(s, False))['outcome'] == 'dismissed' and J(f"select door_open_reviews('{EV}')") == [])
    ok('a seat from another event is refused', J(admit('ticket', ticket(MIA, ev=EV2)))['outcome'] == 'refused')

    # ── the durable record of admissions and reversals ──────────────────────────
    a.q('grant usage on schema public to service_role; grant all on event_tickets, event_rsvps to service_role')
    log = lambda: [tuple(x) for x in a.rows("select seat_kind, seat_id, type from event_admission_log where id > " + mark + " order by id")]
    mark = a.q('select coalesce(max(id),0) from event_admission_log')
    reset(); t = ticket(MIA); rs = rsvp(MIA); s = new()
    J(admit('ticket', t)); J(admit('ticket', t)); a.q(f"update event_rsvps set attended_at=null, attended_by=null where id='{rs}'")
    J(sync(s, 'ticket', t, "now()-interval '5 minutes'"))
    ok('an admission, a repeat scan and an undo log one visit and one reversal', log() == [('rsvp', rs, 'admitted'), ('rsvp', rs, 'admission_reversed')], log())
    J(resolve(s, True))
    ok('a manager re-admitting an older scan is dated after the reversal, so the newest time wins', log()[-1] == ('rsvp', rs, 'admitted') and a.q(f"select type from event_admission_log where seat_id='{rs}' order by at desc limit 1") == 'admitted')
    a.q(f"delete from event_rsvps where id='{rs}'"); ok('the record outlives a removed seat', len(log()) == 3)
    # ── reverse, then readmit at the door: each is its own log row, with its own id ─────────────
    reset(); rs = rsvp(MIA); t = ticket(MIA)
    mark = a.q('select max(id) from event_admission_log')
    ids = lambda: [(int(x[0]), x[1]) for x in a.rows(f"select id, type from event_admission_log where id > {mark} order by id")]
    J(admit('rsvp', rs))
    a.q(f"update event_rsvps set attended_at=null, attended_by=null where id='{rs}'")
    ok('the reversal clears both rows of the pair and stamps when', not seen('event_rsvps', rs) and not seen('event_tickets', t) and a.q(f"select attended_cleared_at from event_rsvps where id='{rs}'"))
    r = race([a, b], [admit('rsvp', rs), admit('ticket', t, COHOST)])
    ok('after a reversal, two stations readmit the person once', outcomes(r) == ['admitted', 'duplicate'], r)
    rows = ids()
    ok('admit, reverse, readmit log three rows, and the readmission has a new, later id',
       [x[1] for x in rows] == ['admitted', 'admission_reversed', 'admitted'] and rows[0][0] < rows[1][0] < rows[2][0], rows)
    J(admit('rsvp', rs)); J(admit('ticket', t))
    ok('a repeat scan after the readmission adds no row', ids() == rows, ids())
    ok('the newest row by time is the readmission', a.q(f"select id from event_admission_log where seat_id='{rs}' order by at desc, id desc limit 1") == str(rows[2][0]))
    mark = a.q('select max(id) from event_admission_log'); g = ticket(email='solo@example.test')
    a.q(f"update event_tickets set attended_at=now(), attended_by='{HOST}' where id='{g}'"); a.q(f"update event_tickets set attended_at=null, attended_by=null where id='{g}'")
    ok('a guest ticket marked and undone from the guest list is logged too', [x[2] for x in log()] == ['admitted', 'admission_reversed'])
    b.q('set role service_role'); b.q('delete from event_admission_log', expect='42501'); b.q("update event_admission_log set at=now()", expect='42501'); b.q('reset role')
    ok('the log cannot be edited, even by the server role', True)

    # ── stamps and redemption stay separate ─────────────────────────────────────
    a.q(f"insert into space_loyalty_programs(space_id,status,stamps_required,welcome_stamps,reward_title,surprise_odds) values('{SP}','on',3,0,'Free tea',0)")
    visit = lambda day: f"select loyalty_record_visit('{SP}','{MIA}','{day}','visit')"
    r = [json.loads(x) for x in race([a, b], [visit('2026-12-19')] * 2)]
    ok('two clients on one visit day add one stamp', sorted(x['stamped'] for x in r) == [False, True] and a.q('select count(*) from loyalty_stamps') == '1')
    J(visit('2026-12-20')); r = [json.loads(x) for x in race([a, b], [visit('2026-12-21')] * 2)]
    ok('two clients on the last visit earn one reward', sum(x['earned'] for x in r) == 1 and a.q('select count(*) from loyalty_rewards') == '1')
    before = a.rows('select id,reward_id from loyalty_stamps order by id')
    reset(); t = ticket(MIA); rs = rsvp(MIA); race([a, b], [admit('ticket', t), admit('ticket', t)])
    a.q(f"update event_rsvps set attended_at=null, attended_by=null where id='{rs}'")
    ok('admitting, scanning twice and undoing leave stamps and rewards alone', a.rows('select id,reward_id from loyalty_stamps order by id') == before and a.q('select redeemed_at from loyalty_rewards') is None)
    # The statement writeRewardHandedOut sends, with its returned row.
    red = lambda who: f"update loyalty_rewards set redeemed_at=now(), redeemed_by='{who}' where space_id='{SP}' and redeemed_at is null returning id"
    r = race([a, b], [red(HOST), red(COHOST)])
    ok('two clients redeem once: one gets the row, one gets nothing', sum(x is not None for x in r) == 1, r)
    first = a.q('select redeemed_by from loyalty_rewards')
    a.q(red(OTHER)); ok('a later redemption does not rewrite who handed it out', a.q('select redeemed_by from loyalty_rewards') == first)
    ok("a second Space's scope reaches no reward", a.q(f"update loyalty_rewards set redeemed_at=now() where space_id='{SP2}' returning id") is None)

    # ── browser roles ───────────────────────────────────────────────────────────
    a.q('grant usage on schema public to authenticated, anon')
    for role in ('anon', 'authenticated'):
        b.q(f'set role {role}')
        b.q('select * from door_scans', expect='42501'); b.q('select * from event_admission_log', expect='42501'); b.q(admit('ticket', t), expect='42501')
        b.q(sync(new(), 'ticket', t), expect='42501'); b.q(resolve(new(), True), expect='42501'); b.q(f"select door_open_reviews('{EV}')", expect='42501')
        b.q('reset role')
    ok('no browser role can read the scans or call a door function', True)
print(f'{passed} checks passed on real PostgreSQL (stations simulated as two clients)')
