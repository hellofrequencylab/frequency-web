#!/usr/bin/env python3
"""Programs on real PostgreSQL 17: the once-a-day Zap payout for a practice log, at the edge of the
member's day.
Run: PGFIX_DIR=<path-b>/bin python3 test/local-db/programs_zap_day_boundary.py

A practice log belongs to the member's LOCAL day. Its Zap payout is capped per day by
award_zaps_atomic, which counts the UTC day. Part 1 shows, with the repo's own function, that a
member is refused the payout for a new local day. Part 2 loads the PROPOSED
award_zaps_atomic_on_day (supabase/migrations/20270402110000_*, not applied anywhere and not yet
called by the app) and shows the same member paid once per local day, with the clock fully
controlled: every earlier payout is written with an explicit time.

What is real: both SQL functions, their advisory lock and grants. zap_transactions is a stub table
with the columns they touch. Nothing here runs the TypeScript."""
import json, os, sys, threading
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
passed = 0
def ok(name, cond, got=None):
    global passed
    if not cond: raise AssertionError(f'{name}: {got}')
    passed += 1; print('ok ', name)

STUBS = """
create table public.zap_transactions (id uuid primary key default gen_random_uuid(), profile_id uuid not null,
  action_type text not null, amount int not null, metadata jsonb, created_at timestamptz not null default now());
grant usage on schema public to authenticated, service_role;
grant select, insert on public.zap_transactions to service_role;
"""
ACTION, CAP, ZAPS = 'practice_logged', 1, 12

with pgfix.database() as db:
    c = db.client()
    c.q(STUBS)
    db.migration(c, 'award_zaps_atomic', ROOT)
    paid = lambda m: int(c.q(f"select count(*) from public.zap_transactions where profile_id='{m}'"))
    log_at = lambda m, ts: c.q(f"insert into public.zap_transactions (profile_id, action_type, amount, created_at) values ('{m}','{ACTION}',{ZAPS},{ts})")
    js = lambda v: json.loads(v) if isinstance(v, str) else v
    award_utc = lambda m: js(c.q(f"select public.award_zaps_atomic('{m}','{ACTION}',{ZAPS},{CAP},'{{}}'::jsonb)"))
    on_day = lambda m, day, tz, expect=None, cl=None: js((cl or c).q(
        f"select public.award_zaps_atomic_on_day('{m}','{ACTION}',{ZAPS},{CAP},'{{}}'::jsonb,'{day}','{tz}')", expect))

    # ── Part 1: today's function, counted on the UTC day ─────────────────────────────────────
    # The function reads the real clock, so pick the member's zone from the current UTC hour: a
    # zone whose local midnight already passed today (UTC). A payout written one second after UTC
    # midnight then falls on the member's YESTERDAY, and "now" on the member's TODAY.
    hour = int(c.q("select extract(hour from (now() at time zone 'UTC'))::int"))
    if hour < 1:
        sys.exit('Part 1 needs a moment at least one hour after UTC midnight. Run it again after 01:00 UTC.')
    zone = f'Etc/GMT+{min(hour, 12)}'           # POSIX sign: Etc/GMT+8 is eight hours BEHIND UTC
    early = "(date_trunc('day', now() at time zone 'UTC') at time zone 'UTC') + interval '1 second'"
    m = uid(1)
    log_at(m, early)
    days = c.rows(f"select (({early}) at time zone '{zone}')::date, (now() at time zone '{zone}')::date")[0]
    ok('the two practice logs are on different days for this member', days[0] != days[1], days)
    r = award_utc(m)
    ok("DEFECT: the member's second day is paid nothing, because both logs share one UTC day",
       r == {'awarded': False, 'capped': True} and paid(m) == 1, r)

    m = uid(2)
    log_at(m, f"({early}) - interval '2 seconds'")          # 23:59:59 UTC yesterday
    r = award_utc(m)
    ok('today the UTC day is the only edge: one second before UTC midnight does not count',
       r == {'awarded': True, 'capped': False} and paid(m) == 2, r)

    # ── Part 2: the proposed function, counted on the member's stated day ────────────────────
    db.migration(c, 'award_zaps_on_the_members_day', ROOT)
    db.migration(c, 'award_zaps_on_the_members_day', ROOT)
    ok('the proposed migration runs twice without error', True)

    LA, AKL = 'America/Los_Angeles', 'Pacific/Auckland'
    # Monday 2027-03-01 17:30 in Los Angeles is 01:30 UTC on Tuesday. Tuesday's log is the same UTC day.
    m = uid(3)
    log_at(m, "timestamptz '2027-03-02 01:30:00+00'")
    r = on_day(m, '2027-03-02', LA)
    ok('Los Angeles: an evening log on Monday does not use up Tuesday', r == {'awarded': True, 'capped': False}, r)
    r = on_day(m, '2027-03-01', LA)
    ok('Los Angeles: Monday itself is already paid', r == {'awarded': False, 'capped': True}, r)

    # The edges of one local day, to the second. Tuesday in Los Angeles is 08:00 UTC to 08:00 UTC.
    for label, ts, capped in [
        ('the last second of Monday', '2027-03-02 07:59:59+00', False),
        ('the first second of Tuesday', '2027-03-02 08:00:00+00', True),
        ('the last second of Tuesday', '2027-03-03 07:59:59+00', True),
        ('the first second of Wednesday', '2027-03-03 08:00:00+00', False),
    ]:
        m = uid(10 + passed)
        log_at(m, f"timestamptz '{ts}'")
        r = on_day(m, '2027-03-02', LA)
        ok(f'Los Angeles Tuesday: a payout in {label} {"counts" if capped else "does not count"}', r['capped'] is capped, r)

    # East of UTC: two logs on one Auckland day that straddle UTC midnight are one day, not two.
    m = uid(30)
    log_at(m, "timestamptz '2027-03-01 23:30:00+00'")       # 12:30 on Tuesday in Auckland
    r = on_day(m, '2027-03-02', AKL)                        # asked again that Tuesday afternoon
    ok('Auckland: a second log the same local day is not paid again across UTC midnight', r == {'awarded': False, 'capped': True}, r)

    # Clock changes. Los Angeles 2027-03-14 is 23 hours long, 2027-11-07 is 25 hours long.
    for day, first, last, after in [
        ('2027-03-14', '2027-03-14 08:00:00+00', '2027-03-15 06:59:59+00', '2027-03-15 07:00:00+00'),
        ('2027-11-07', '2027-11-07 07:00:00+00', '2027-11-08 07:59:59+00', '2027-11-08 08:00:00+00'),
    ]:
        for label, ts, capped in [('first second', first, True), ('last second', last, True), ('second after', after, False)]:
            m = uid(40 + passed)
            log_at(m, f"timestamptz '{ts}'")
            r = on_day(m, day, LA)
            ok(f'clock-change day {day}: the {label} is {"inside" if capped else "outside"} the day', r['capped'] is capped, r)

    # Two requests for the same member and day at the same moment: one payout. The payout itself is
    # stamped with the real clock, so the day asked for here is the member's real today.
    today_la = c.q(f"select (now() at time zone '{LA}')::date::text")
    for i in range(12):
        m = uid(100 + i); a, b = db.client(), db.client(); out = [None, None]; gate = threading.Barrier(2)
        def go(k, cl):
            gate.wait(); out[k] = on_day(m, today_la, LA, cl=cl)
        ts = [threading.Thread(target=go, args=(k, cl)) for k, cl in enumerate((a, b))]
        [t.start() for t in ts]; [t.join() for t in ts]
        if sorted(o['awarded'] for o in out) != [False, True] or paid(m) != 1:
            raise AssertionError(f'round {i}: {out} rows={paid(m)}')
    ok('two requests at the same moment pay once, in 12 rounds', True)

    # The old and the new function share one lock and one ledger.
    m = uid(200)
    r1 = award_utc(m); r2 = on_day(m, c.q("select (now() at time zone 'UTC')::date::text"), 'UTC')
    ok('a payout by the current function is counted by the proposed one', r1['awarded'] and r2 == {'awarded': False, 'capped': True}, (r1, r2))

    m = uid(201)
    on_day(m, '2027-03-02', 'Not/AZone', expect='22023')
    on_day(m, 'not-a-day', LA, expect='22007')
    ok('an unknown time zone or a malformed day is refused, never treated as UTC', paid(m) == 0)
    free = lambda: js(c.q(f"select public.award_zaps_atomic_on_day('{m}','{ACTION}',{ZAPS},null,'{{}}'::jsonb,'{today_la}','{LA}')"))
    r, r1 = free(), free()
    r2 = js(c.q(f"select public.award_zaps_atomic_on_day('{m}','{ACTION}',0,null,'{{}}'::jsonb,'{today_la}','{LA}')"))
    ok('no cap pays every time, and a zero amount never pays', r['awarded'] and r1['awarded'] and not r2['awarded'] and paid(m) == 2, (r, r1, r2))

    c.q("set role authenticated")
    on_day(uid(202), '2027-03-02', LA, expect='42501')
    c.q("reset role")
    ok('a signed-in member cannot call the proposed function', paid(uid(202)) == 0)

print(f'\n{passed} checks passed on real PostgreSQL')
