#!/usr/bin/env python3
"""Reward notices on real PostgreSQL 17: the month's count and the write under one lock.
Run: PGFIX_DIR=<folder holding pgfix.py> python3 test/local-db/space_reward_notices.py

Loads the drafted migration 20270403020100 over minimal stub tables. Every row is invented. Requests are
SIMULATED as independent database sessions sending the call lib/spaces/counted-meters.ts sends. The
database is local, on a unix socket, and dropped at the end."""
import json, os, sys, threading
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
STUDIO, SECOND = uid(11), uid(12)

passed = 0
def ok(name, cond, got=None):
    global passed
    if not cond: raise AssertionError(f'{name}: {got}')
    passed += 1; print('ok ', name)

def attempt(c, sql):
    """Run one statement; return its first cell, or 'ERR <SQLSTATE> <message>'."""
    try: return c.q(sql)
    except AssertionError as e:
        state, _, msg = str(e).partition(':')
        return f'ERR {state} {msg.strip()}'

def race(clients, sqls):
    """Run one statement per session at the same moment."""
    out = [None] * len(clients); gate = threading.Barrier(len(clients))
    def run(i):
        gate.wait(); out[i] = attempt(clients[i], sqls[i])
    ts = [threading.Thread(target=run, args=(i,)) for i in range(len(clients))]
    [t.start() for t in ts]; [t.join() for t in ts]
    return out

def behind(first, second):
    """Hold the first session's transaction open, show the second one waits, then finish the first with `end`."""
    (a, sql_a, end), (b, sql_b) = first, second
    out = {}
    a.q('begin'); out['a'] = attempt(a, sql_a)
    t = threading.Thread(target=lambda: out.__setitem__('b', attempt(b, sql_b)))
    t.start(); t.join(0.4)
    waited = t.is_alive()
    a.q(end); t.join(10)
    return out['a'], out['b'], waited


with pgfix.database() as db:
    a, b = db.client(), db.client()
    a.q("create table public.spaces (id uuid primary key, type text not null default 'business', plan text)")
    a.q(f"insert into public.spaces (id) values ('{STUDIO}'), ('{SECOND}')")
    for _ in range(2): db.migration(a, 'space_reward_notices', ROOT)   # twice: idempotent
    a.q('grant usage on schema public to authenticated, anon')
    for role in ('authenticated', 'anon'):
        b.q('set role ' + role)
        denied = [attempt(b, s) for s in ('select count(*) from space_reward_notices',
            f"select public.space_reward_notice_accept('{STUDIO}', 'k', 1, current_date)",
            f"select public.space_reward_notice_release('{STUDIO}', 'k')")]
        ok(f'{role} cannot read, take or free a notice place', all(r.startswith('ERR 42501') for r in denied), denied)
        b.q('reset role')

    # ── 11. Reward notices: unique accepted sends in a month ──────────────────────────────────────────
    def accept(c, key, cap, month='2027-02-01', space=STUDIO):
        return json.loads(c.q(f"select public.space_reward_notice_accept('{space}', '{key}', {'null' if cap is None else cap}, '{month}')"))
    held = lambda month='2027-02-01', space=STUDIO: int(a.q(f"select count(*) from space_reward_notices where space_id='{space}' and period_start='{month}'"))
    for i in range(2): accept(a, f'visit-{i}', 3)
    sql = lambda key: f"select public.space_reward_notice_accept('{STUDIO}', '{key}', 3, '2027-02-01')"
    out = [json.loads(r)['status'] for r in race([a, b], [sql('visit-a'), sql('visit-b')])]
    ok('Notices, the last place: exactly one of two simultaneous sends is accepted', sorted(out) == ['accepted', 'over_cap'] and held() == 3, out)
    a.q('delete from space_reward_notices')
    out = [json.loads(r)['status'] for r in race([a, b], [sql('same-visit'), sql('same-visit')])]
    ok('the same event sent twice at once is one notice and one unit', sorted(out) == ['accepted', 'replayed'] and held() == 1, out)
    ok('a retry later is replayed, never counted again', accept(a, 'same-visit', 3)['status'] == 'replayed' and held() == 1)
    accept(a, 'v2', 3); accept(a, 'v3', 3)
    ok('at the cap a new event is refused and reports the count', accept(a, 'v4', 3) == {'status': 'over_cap', 'used': 3} and held() == 3)
    ok('at the cap a retry of an accepted event still reads as replayed, not as refused', accept(a, 'v2', 3)['status'] == 'replayed')
    ok('a notice that reached nobody gives its place back, once',
       a.q(f"select public.space_reward_notice_release('{STUDIO}', 'v3')") == 't' and a.q(f"select public.space_reward_notice_release('{STUDIO}', 'v3')") == 'f'
       and accept(a, 'v4', 3)['status'] == 'accepted' and held() == 3)
    a.q('begin'); r = accept(a, 'v5', 4); a.q('rollback')
    ok('an accept that is rolled back holds nothing', r['status'] == 'accepted' and held() == 3 and accept(b, 'v6', 4)['status'] == 'accepted')
    ra, rb, waited = behind((a, f"select public.space_reward_notice_accept('{STUDIO}', 'v7', 5, '2027-02-01')", 'commit'),
                            (b, f"select public.space_reward_notice_accept('{STUDIO}', 'v8', 5, '2027-02-01')"))
    ok('a second accept waits for the first and counts what it wrote',
       waited and json.loads(ra)['status'] == 'accepted' and json.loads(rb)['status'] == 'over_cap', (ra, rb, waited))
    ok('a new month starts its own count and last month is kept', accept(a, 'march-1', 3, '2027-03-01')['status'] == 'accepted' and held() == 5 and held('2027-03-01') == 1)
    ok('another Space has its own count', accept(a, 'same-visit', 1, space=SECOND)['status'] == 'accepted' and held(space=SECOND) == 1)
    ok('no cap means no limit', all(accept(a, f'free-{i}', None)['status'] == 'accepted' for i in range(5)))
    ok('a move to a lower number keeps every row and refuses only the next notice', accept(a, 'after-downgrade', 2)['status'] == 'over_cap' and held() == 10)
    ok('a missing identity is refused outright', attempt(a, f"select public.space_reward_notice_accept('{STUDIO}', '', 3, '2027-02-01')").startswith('ERR 22023'))

print(f'\n{passed} checks passed on real PostgreSQL 17')
