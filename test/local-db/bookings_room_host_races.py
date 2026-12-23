"""Room and practitioner reservations on a real, disposable PostgreSQL. No network, no shared database.

The booking tables, triggers and exclusion rules are the repo's own migrations. Spaces, team seats,
profiles, events and commerce rows are minimal stand-ins. Every race is separate sessions released
together, repeated, and must leave exactly one winner.

Run:  PGFIX_DIR=/path/to/path-b/bin python3 test/local-db/bookings_room_host_races.py
"""
import os, re, sys, threading
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, os.environ.get('PGFIX_DIR', ''))
try:
    import pgfix
except ImportError:
    sys.exit('PGFIX_DIR must name the folder holding pgfix.py (the disposable Postgres helper).')

passed = 0
def check(label, got, want):
    global passed
    assert got == want, f'{label}: got {got!r}, wanted {want!r}'
    passed += 1; print('  ok ', label)

def uid(kind, n): return f'{kind}0000000-0000-4000-8000-{n:012d}'
SPACE, OTHER = uid('c', 1), uid('c', 2)
OWNER, ANA, BO, GONE = (uid('b', n) for n in (1, 2, 3, 4))
MEMBERS = [uid('a', n) for n in range(1, 9)]
MASSAGE, YOGA, OPEN, PAIR, PLAIN, FAR = (uid('d', n) for n in range(1, 7))

SCHEMA = """
create table profiles(id uuid primary key);
create table spaces(id uuid primary key, owner_profile_id uuid, status text not null default 'active');
create table space_members(space_id uuid, profile_id uuid, role text, status text, primary key(space_id, profile_id));
create table commerce_orders(id uuid primary key, status text);
create table commerce_products(id uuid primary key, owner_kind text, owner_space_id uuid, product_kind text, booking_space_id uuid);
create table events(id uuid primary key, title text, host_space_id uuid, status text, is_cancelled boolean, removed_at timestamptz, starts_at timestamptz);
create table event_rsvps(id uuid primary key, event_id uuid, profile_id uuid, status text, approval_status text, attended_at timestamptz, from_ticket_id uuid);
create table event_tickets(id uuid primary key, event_id uuid, buyer_profile_id uuid, status text, refunded_at timestamptz, attended_at timestamptz);
"""
MIGRATIONS = ['space_booking', 'bookable_services', 'space_service_types', 'space_booking_lifecycle', 'space_bookings_guest',
              'space_bookings_guest_confirm', 'space_bookings_no_overlap', 'space_service_hosts',
              'booking_shared_rooms', 'booking_attendance', 'booking_same_booker_once']

def build(db):
    a = db.client(); a.q(SCHEMA)
    for m in MIGRATIONS: db.migration(a, m, ROOT)
    db.migration(a, 'booking_same_booker_once', ROOT)  # A second apply changes nothing.
    for p in [OWNER, ANA, BO, GONE, *MEMBERS]: a.q(f"insert into profiles values('{p}')")
    a.q(f"insert into spaces values('{SPACE}','{OWNER}'),('{OTHER}','{OWNER}')")
    a.q(f"insert into space_members values('{SPACE}','{ANA}','editor','active'),('{SPACE}','{BO}','editor','active'),('{SPACE}','{GONE}','editor','suspended')")
    for sid, space, mode, room, hosts in [
        (MASSAGE, SPACE, 'turns', 'east', [ANA, BO]), (YOGA, SPACE, 'turns', 'east', [BO, GONE]),
        (OPEN, SPACE, 'turns', None, [ANA, BO]), (PAIR, SPACE, 'together', None, [ANA, BO]),
        (PLAIN, SPACE, None, 'east', []), (FAR, OTHER, None, 'east', [])]:
        a.q(f"insert into space_service_types(id,space_id,name,host_mode,room_key) values('{sid}','{space}','Sample',{lit(mode)},{lit(room)})")
        for i, h in enumerate(hosts):
            a.q(f"insert into space_service_type_hosts(space_id,service_type_id,profile_id,sort_order) values('{space}','{sid}','{h}',{i})")
    return a

def lit(v): return 'null' if v is None else f"'{v}'"
def book(member, service, host=None, start='10:00', end='11:00', space=SPACE, status='confirmed', old=None, guest=None):
    who = 'null' if guest else lit(member)
    return (f"insert into space_bookings(space_id,member_profile_id,guest_name,guest_email,service_type_id,host_profile_id,starts_at,ends_at,status,rescheduled_from) "
            f"values('{space}',{who},{lit('Sample' if guest else None)},{lit(guest)},{lit(service)},{lit(host)},'2027-05-04 {start}Z','2027-05-04 {end}Z','{status}',{lit(old)}) returning id")

def attempt(c, sql):
    """The new id, or the refusal's SQLSTATE."""
    try: return c.q(sql)
    except AssertionError as e:
        m = re.match(r'^([0-9A-Z]{5}):', str(e))
        if not m: raise
        return m.group(1)

def race(clients, sqls):
    out = [None] * len(sqls); gate = threading.Barrier(len(sqls))
    def run(i):
        try:
            gate.wait(); out[i] = attempt(clients[i], sqls[i])
        except BaseException as e: out[i] = e
    ts = [threading.Thread(target=run, args=(i,)) for i in range(len(sqls))]
    for t in ts: t.start()
    for t in ts: t.join()
    for o in out:
        if isinstance(o, BaseException): raise o
    return out

def won(out): return sum(len(o) == 36 for o in out)
def live(a): return int(a.q("select count(*) from space_bookings where status in ('confirmed','pending')"))
def clear(a): a.q('delete from space_bookings')

ROUNDS = 25
# 40P01: two overlap checks can wait on each other. Postgres ends one, the other lands, and the app
# answers the loser with "just taken" like any other refusal.
def always(a, clients, label, sqls, winners=1, refusals=('23505', '23P01', '40P01')):
    seen = set()
    for _ in range(ROUNDS):
        clear(a); out = race(clients, sqls)
        assert won(out) == winners, f'{label}: {out}'
        assert live(a) == winners, f'{label}: {live(a)} live rows'
        seen |= {o for o in out if len(o) == 5}
    assert seen <= set(refusals), f'{label}: unexpected refusal {seen}'
    check(f'{label} ({ROUNDS} rounds)', True, True)

with pgfix.database() as db:
    a = build(db); cs = [db.client() for _ in range(6)]

    print('1. Races')
    always(a, cs, 'one room, two practitioners: one booking lands',
           [book(MEMBERS[0], MASSAGE, ANA), book(MEMBERS[1], MASSAGE, BO)])
    always(a, cs, 'one room, two services, times that only overlap',
           [book(MEMBERS[0], MASSAGE, ANA), book(MEMBERS[1], YOGA, BO, '10:30', '11:30')])
    always(a, cs, 'one practitioner, two services, only one with a room',
           [book(MEMBERS[0], MASSAGE, ANA), book(MEMBERS[1], OPEN, ANA, '10:45', '11:45')])
    always(a, cs, 'two practitioners, no shared room: both land',
           [book(MEMBERS[0], OPEN, ANA), book(MEMBERS[1], OPEN, BO)], winners=2)
    always(a, cs, 'a session needing both practitioners against a session with one of them',
           [book(MEMBERS[0], PAIR), book(MEMBERS[1], OPEN, ANA)])
    always(a, cs, 'a paid hold against a free booking for the same room',
           [book(MEMBERS[0], MASSAGE, ANA, status='pending'), book(MEMBERS[1], PLAIN)])
    always(a, cs, 'six people ask for one practitioner at once',
           [book(m, OPEN, ANA) for m in MEMBERS[:6]])
    always(a, cs, 'the same person submits twice and a second practitioner is free',
           [book(MEMBERS[0], OPEN, ANA), book(MEMBERS[0], OPEN, BO)], refusals=('23505',))
    always(a, cs, 'the same website guest submits twice, with different capitals',
           [book(None, OPEN, ANA, guest='sam@example.test'), book(None, OPEN, BO, guest='Sam@Example.test')], refusals=('23505',))
    for _ in range(ROUNDS):
        clear(a); old = a.q(book(MEMBERS[0], MASSAGE, ANA))
        out = race(cs, [book(MEMBERS[0], MASSAGE, ANA, s, e, old=old) for s, e in [('12:00', '13:00'), ('14:00', '15:00')]])
        assert won(out) == 1 and live(a) == 1, (out, live(a))
    check(f'two tabs move one booking: one move lands and the old time is released ({ROUNDS} rounds)', True, True)

    print('2. Rules that hold one at a time')
    clear(a); old = a.q(book(MEMBERS[0], MASSAGE, ANA))
    check('a room is one per Space, not shared across Spaces', won([attempt(a, book(MEMBERS[1], FAR, space=OTHER))]), 1)
    check('back to back in one room is allowed', won([attempt(a, book(MEMBERS[1], PLAIN, start='11:00', end='12:00'))]), 1)
    check('a booking may move to a time overlapping its own old time', won([attempt(a, book(MEMBERS[0], MASSAGE, ANA, '09:30', '10:30', old=old))]), 1)
    check('the old time is free again', a.q(f"select status from space_bookings where id='{old}'"), 'cancelled')
    clear(a); held = a.q(book(MEMBERS[0], MASSAGE, ANA, status='pending'))
    check('a hold keeps the room', attempt(a, book(MEMBERS[1], PLAIN)), '23P01')
    a.q(f"update space_bookings set status='cancelled' where id='{held}'")
    check('a released hold gives the room back', won([attempt(a, book(MEMBERS[1], PLAIN))]), 1)
    clear(a); mine = a.q(book(MEMBERS[0], OPEN, ANA)); a.q(f"update space_bookings set status='cancelled' where id='{mine}'")
    check('the same person can take their time again after cancelling', won([attempt(a, book(MEMBERS[0], OPEN, BO))]), 1)
    clear(a)
    check('a suspended practitioner takes no new booking', attempt(a, book(MEMBERS[0], YOGA, GONE)), '23514')
    a.q(f"update space_members set status='suspended' where profile_id='{ANA}'")
    check('a session needing everyone stops when one is suspended', attempt(a, book(MEMBERS[0], PAIR)), '23514')
    a.q(f"update space_members set status='active' where profile_id='{ANA}'")
    a.q(book(MEMBERS[0], MASSAGE, ANA)); a.q(f"update space_service_types set room_key='west' where id='{PLAIN}'")
    check('moving a service to another room frees it, and the earlier booking keeps its own room',
          (won([attempt(a, book(MEMBERS[1], OPEN, BO))]), a.q("select room_key from space_bookings where room_key is not null")), (1, 'east'))
    print('3. An older database with a duplicate already in it')
    a.q('drop trigger space_bookings_z_same_booker on space_bookings'); clear(a)
    a.q(book(MEMBERS[0], OPEN, ANA)); a.q(book(MEMBERS[0], OPEN, BO))
    db.migration(a, 'booking_same_booker_once', ROOT)
    check('the migration still applies and keeps both rows', live(a), 2)
    check('public roles cannot call the trigger function',
          a.q("select has_function_privilege('anon','space_bookings_same_booker()','execute') or has_function_privilege('authenticated','space_bookings_same_booker()','execute')"), 'f')
print(f'{passed} checks passed')
