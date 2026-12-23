#!/usr/bin/env python3
"""Check-in & Loyalty on real PostgreSQL 17: a member who holds an RSVP AND a ticket is one person,
admitted once and rewarded once, across two stations, an offline retry and a reversal.
Run: PGFIX_DIR=<path-b>/bin python3 test/local-db/checkin_one_admission_one_reward.py

What is real: the repo's own migrations for the door (20270402030000), the engagement ledger
(20240215000000) and award_zaps_atomic (20270322000000), over minimal stub tables.
What is simulated: two stations and two phones are two database clients. The statements are the ones
the app sends:
  admit()/sync()  app/(main)/scan/door/[slug]/actions.ts -> door_admit_seat / door_sync_scan
  check_in()      app/(main)/events/actions.ts checkInEvent: the ledger upsert keyed
                  event_checkin:<event>:<profile> (ON CONFLICT DO NOTHING), and only when that row
                  was written, the event_attend Zaps through award_zaps_atomic
The reward is paid with NO daily cap here, so only the ledger key can stop a second payout.
Not a physical two-device check."""
import json, os, sys, threading
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
HOST, COHOST, LEE = uid(1), uid(2), uid(4)
EV2 = uid(12)
ROUNDS = 20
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
create table profiles(id uuid primary key, display_name text, auth_user_id uuid);
create table spaces(id uuid primary key);
create table events(id uuid primary key, is_cancelled boolean not null default false);
create table event_tickets(id uuid primary key, event_id uuid references events(id), buyer_profile_id uuid references profiles(id),
  guest_email text, status text not null default 'succeeded', refunded_at timestamptz, transferred_at timestamptz,
  attended_at timestamptz, attended_by uuid references profiles(id) on delete set null, created_at timestamptz not null default clock_timestamp());
create table event_rsvps(id uuid primary key, event_id uuid references events(id), profile_id uuid references profiles(id),
  guest_email text, status text not null default 'going', approval_status text not null default 'none',
  from_ticket_id uuid references event_tickets(id) on delete set null,
  attended_at timestamptz, attended_by uuid references profiles(id) on delete set null);
create table public.zap_transactions (id uuid primary key default gen_random_uuid(), profile_id uuid not null,
  action_type text not null, amount int not null, metadata jsonb, created_at timestamptz not null default now());
create function extensions.gen_random_bytes(n int) returns bytea language sql volatile
  as $$ select substr(decode(md5(random()::text) || md5(random()::text), 'hex'), 1, n) $$;
"""

def race(clients, jobs):
    """Start every job together, one connection each, and return the replies."""
    out, gate = [None] * len(jobs), threading.Barrier(len(jobs))
    def run(i):
        gate.wait()
        try: out[i] = jobs[i](clients[i])
        except Exception as e: out[i] = e
    ts = [threading.Thread(target=run, args=(i,)) for i in range(len(jobs))]
    [t.start() for t in ts]; [t.join() for t in ts]
    for o in out:
        if isinstance(o, Exception): raise o
    return out

def admit(kind, seat, ev, by=HOST):
    return lambda c: json.loads(c.q(f"select door_admit_seat('{ev}','{kind}','{seat}','{by}')"))['outcome']
def sync(scan, kind, seat, ev, at="now()", by=COHOST):
    return lambda c: json.loads(c.q(f"select door_sync_scan('{scan}','{ev}','{kind}','{seat}',{at},'{by}',null,false)"))['outcome']
def check_in(member, ev):
    """checkInEvent's two writes. True when this call paid the reward."""
    def run(c):
        row = c.q("insert into engagement_events (idempotency_key, source, event_type, actor_profile_id, context, verified_at) "
                  f"values ('event_checkin:{ev}:{member}','web','practice.verified','{member}','{{\"kind\":\"event_checkin\"}}', now()) "
                  "on conflict (idempotency_key) do nothing returning id")
        if not row:
            return False
        return json.loads(c.q(f"select award_zaps_atomic('{member}','event_attend',5,null,'{{}}'::jsonb)")).get('awarded') is True
    return run

with pgfix.database() as db:
    a, b, c3, c4 = db.client(), db.client(), db.client(), db.client()
    a.q(STUBS)
    for m in ('engagement_events', 'award_zaps_atomic', 'door_admits_one_person_once'):
        db.migration(a, m, ROOT)
    for p, n in ((HOST, 'Sample Host'), (COHOST, 'Sample Cohost'), (LEE, 'Lee Local')):
        a.q(f"insert into profiles values('{p}','{n}')")
    a.q(f"insert into events(id) values('{EV2}')")

    def person(name='Mia Local'):
        m = new(); a.q(f"insert into profiles values('{m}','{name}')"); return m
    def event():
        e = new(); a.q(f"insert into events(id) values('{e}')"); return e
    def ticket(ev, owner=None, email=None):
        i = new(); a.q(f"insert into event_tickets(id,event_id,buyer_profile_id,guest_email) values('{i}','{ev}',{f'{owner!r}' if owner else 'null'},{f'{email!r}' if email else 'null'})"); return i
    def rsvp(ev, owner=None, email=None):
        i = new(); a.q(f"insert into event_rsvps(id,event_id,profile_id,guest_email) values('{i}','{ev}',{f'{owner!r}' if owner else 'null'},{f'{email!r}' if email else 'null'})"); return i
    seen = lambda t, i: a.q(f"select attended_at from {t} where id='{i}'")
    log = lambda ev: [x[0] for x in a.rows(f"select type from event_admission_log where event_id='{ev}' order by id")]
    rewards = lambda m: int(a.q(f"select count(*) from zap_transactions where profile_id='{m}' and action_type='event_attend'"))
    ledger = lambda m, ev: int(a.q(f"select count(*) from engagement_events where idempotency_key='event_checkin:{ev}:{m}'"))
    def undo(rs): a.q(f"update event_rsvps set attended_at=null, attended_by=null where id='{rs}'")

    # ── RSVP pass at one station, ticket pass at the other, and the member taps check-in on two phones ──
    for i in range(ROUNDS):
        ev, m = event(), person()
        rs, t = rsvp(ev, m), ticket(ev, m)
        r = race([a, b, c3, c4], [admit('rsvp', rs, ev), admit('ticket', t, ev, COHOST), check_in(m, ev), check_in(m, ev)])
        if sorted(r[:2]) != ['admitted', 'duplicate'] or sorted(r[2:]) != [False, True]: raise AssertionError((i, r))
        if log(ev) != ['admitted'] or rewards(m) != 1 or ledger(m, ev) != 1: raise AssertionError((i, log(ev), rewards(m)))
        if not (seen('event_rsvps', rs) == seen('event_tickets', t) != None): raise AssertionError((i, 'pair'))
    ok(f'{ROUNDS} races: RSVP pass and ticket pass on two stations, check-in on two phones: one admission, one reward', True)

    # ── an offline scan replayed, against a live scan at the other station ──
    for i in range(ROUNDS):
        ev, m = event(), person()
        rs, t, scan = rsvp(ev, m), ticket(ev, m), new()
        r = race([a, b, c3, c4], [sync(scan, 'ticket', t, ev), sync(scan, 'ticket', t, ev), admit('rsvp', rs, ev), check_in(m, ev)])
        if log(ev) != ['admitted']: raise AssertionError((i, r, log(ev)))
        if r[0] != r[1]: raise AssertionError((i, 'the same scan got two answers', r))
        again = [sync(scan, 'ticket', t, ev)(a), check_in(m, ev)(b), sync(scan, 'ticket', t, ev)(b)]
        if again[0] != r[0] or again[2] != r[0] or again[1] is not False: raise AssertionError((i, r, again))
        if log(ev) != ['admitted'] or rewards(m) != 1: raise AssertionError((i, log(ev), rewards(m)))
        if a.q(f"select count(*) from door_scans where event_id='{ev}'") != '1': raise AssertionError((i, 'scan rows'))
    ok(f'{ROUNDS} races: the same offline scan sent twice at once and twice later, beside a live scan: one admission, one scan row, one reward', True)

    # ── reverse, then readmit ──
    ev, m = event(), person()
    rs, t = rsvp(ev, m), ticket(ev, m)
    admit('ticket', t, ev)(a); check_in(m, ev)(a)
    ok('admitted by the ticket pass and checked in: one admission, one reward', log(ev) == ['admitted'] and rewards(m) == 1)
    undo(rs)
    ok('the host takes the admission back: both rows clear, the reward already paid stays one',
       not seen('event_rsvps', rs) and not seen('event_tickets', t) and log(ev) == ['admitted', 'admission_reversed'] and rewards(m) == 1)
    ok('checking in again while reversed pays nothing', check_in(m, ev)(a) is False and rewards(m) == 1)
    r = race([a, b, c3, c4], [admit('rsvp', rs, ev), admit('ticket', t, ev, COHOST), check_in(m, ev), check_in(m, ev)])
    ok('two stations readmit once while two phones check in again: a second admission row, still one reward',
       sorted(r[:2]) == ['admitted', 'duplicate'] and r[2:] == [False, False]
       and log(ev) == ['admitted', 'admission_reversed', 'admitted'] and rewards(m) == 1 and ledger(m, ev) == 1, (r, log(ev), rewards(m)))
    for _ in range(3):
        undo(rs); admit('rsvp', rs, ev)(a); check_in(m, ev)(b)
    ok('three more reversals and readmissions: nine log rows, one reward', len(log(ev)) == 9 and rewards(m) == 1, (log(ev), rewards(m)))
    standing = a.rows(f"select type from event_admission_log where event_id='{ev}' order by at desc, id desc limit 1")[0][0]
    distinct = a.q(f"select count(*) from event_admission_log where event_id='{ev}' and type='admitted'")
    ok('the newest row says admitted; a consumer keyed on the log id sees five ids for this one person', standing == 'admitted' and distinct == '5', distinct)

    # ── the order does not matter, and nobody else is affected ──
    ev, m = event(), person()
    rs, t = rsvp(ev, m), ticket(ev, m)
    first = check_in(m, ev)(a)
    r = race([a, b], [admit('rsvp', rs, ev), admit('ticket', t, ev, COHOST)])
    ok('check-in first, then both passes scanned: one reward, one admission', first is True and sorted(r) == ['admitted', 'duplicate'] and rewards(m) == 1 and log(ev) == ['admitted'])
    lee_rs = rsvp(ev, LEE)
    admit('rsvp', lee_rs, ev)(a)
    ok('another member at the same event is admitted and rewarded once, in their own right',
       check_in(LEE, ev)(a) is True and check_in(LEE, ev)(b) is False and rewards(LEE) == 1 and log(ev) == ['admitted', 'admitted'])
    t2 = ticket(EV2, m)
    ok('the same member at a second event earns that event\'s reward once',
       admit('ticket', t2, EV2)(a) == 'admitted' and check_in(m, EV2)(a) is True and check_in(m, EV2)(b) is False and rewards(m) == 2)
    friend = ticket(ev, m)
    ok('a second ticket the member bought admits a friend and pays the member nothing more',
       admit('ticket', friend, ev)(a) == 'admitted' and check_in(m, ev)(a) is False and rewards(m) == 2 and len(log(ev)) == 3)

    # ── a guest pair has no account, so there is one admission and nothing to reward ──
    ev = event()
    g_t = ticket(ev, email='guest@example.test'); g_rs = rsvp(ev, email='guest@example.test')
    a.q(f"update event_rsvps set from_ticket_id='{g_t}' where id='{g_rs}'")
    before = int(a.q('select count(*) from zap_transactions'))
    r = race([a, b], [admit('rsvp', g_rs, ev), admit('ticket', g_t, ev, COHOST)])
    ok('a guest\'s RSVP and ticket admit once and write no reward', sorted(r) == ['admitted', 'duplicate'] and log(ev) == ['admitted']
       and int(a.q('select count(*) from zap_transactions')) == before, (r, log(ev)))

print(f'{passed} checks passed')
