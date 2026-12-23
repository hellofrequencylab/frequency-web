#!/usr/bin/env python3
"""A paying member waits for a place in a full Circle, on real PostgreSQL 17: queued when a place opens,
longest wait first, one job per place, never past the cap, and never for someone who left by choice.
Run: PGFIX_DIR=<folder with pgfix.py> python3 test/local-db/circle_place_waits.py
Every row is invented. The cap, the member count and the waits are the repo's own migrations over stubs."""
import json, os, sys, threading
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
SP, CIRCLE, TIER, TIER2 = uid(1), uid(2), uid(3), uid(4)
P = [uid(100 + i) for i in range(40)]
checks = 0


def check(name, got, want):
    global checks
    assert got == want, f'{name}: got {got!r}, wanted {want!r}'
    checks += 1
    print(f'ok  {name}')


STUBS = """
create table profiles(id uuid primary key);
create table circles(id uuid primary key, space_id uuid, member_count int not null default 0, member_cap int);
create table space_membership_tiers(id uuid primary key, space_id uuid, circle_id uuid);
create table space_memberships(id uuid primary key default gen_random_uuid(), space_id uuid, member_profile_id uuid, tier_id uuid, status text);
create table memberships(id uuid primary key default gen_random_uuid(), profile_id uuid not null references profiles(id) on delete cascade,
  circle_id uuid not null references circles(id) on delete cascade, status text not null default 'active', granted_by_tier_id uuid, unique(profile_id, circle_id));
create table notification_queue(id bigint generated always as identity primary key, kind text not null, payload jsonb not null, max_attempts int, status text default 'pending');
grant all on notification_queue, memberships, circles to service_role;
"""

with pgfix.database() as db:
    a, b = db.client(), db.client()
    a.q(STUBS)
    a.q((ROOT / 'supabase/migrations/20270345000500_circle_member_cap_counts_reactivation.sql').read_text())
    db.migration(a, 'circle_place_waits', ROOT); db.migration(a, 'circle_place_waits', ROOT)
    for fn in ('wait_for_circle_place(uuid,uuid,uuid)', 'offer_circle_places(uuid)', 'leave_circle_place_line(uuid)'):
        check(f'{fn} is for the service role only',
              [a.q(f"select has_function_privilege('{r}', 'public.{fn}', 'execute')") for r in ('anon', 'authenticated', 'service_role')], ['f', 'f', 't'])
    a.q(f"insert into profiles select unnest(array{P!r}::uuid[]); insert into circles values('{CIRCLE}','{SP}',0,2)")
    a.q(f"insert into space_membership_tiers values('{TIER}','{SP}','{CIRCLE}'),('{TIER2}','{SP}','{CIRCLE}')")

    join = lambda i, c=a: c.q(f"insert into memberships(profile_id,circle_id,granted_by_tier_id) values('{P[i]}','{CIRCLE}','{TIER}') on conflict (profile_id, circle_id) do nothing")
    leave = lambda i, c=a: c.q(f"delete from memberships where profile_id='{P[i]}'")
    pays = lambda i, tier=TIER: a.q(f"insert into space_memberships(space_id,member_profile_id,tier_id,status) values('{SP}','{P[i]}','{tier}','active')")
    wait = lambda i, tier=TIER, c=a: c.q(f"select wait_for_circle_place('{CIRCLE}','{P[i]}','{tier}')")
    active = lambda: int(a.q(f"select count(*) from memberships where circle_id='{CIRCLE}' and status='active'"))
    line = lambda: [P.index(r[0]) for r in a.rows("select profile_id from circle_place_waits order by created_at, id")]
    def jobs():
        got = [P.index(r[0]) for r in a.rows("select payload->>'profileId' from notification_queue where kind='membership_access_sync' order by id")]
        a.q('delete from notification_queue'); return got

    join(0); join(1)
    for i in (2, 3, 4): pays(i); wait(i)
    check('members a full Circle turned away wait in order, and nothing is queued', (line(), jobs()), ([2, 3, 4], []))
    wait(2)
    check('being turned away twice keeps one place in line', line(), [2, 3, 4])
    leave(0)
    a.q("select 1")
    check('one place opens: one job, for the longest wait', jobs(), [2])
    join(2)
    check('joining ends the wait', line(), [3, 4])
    leave(2)
    check('leaving by choice offers the place on, and not to the one who left', (jobs(), line()), ([3], [3, 4]))
    try: join(5); join(6); over = 'joined'
    except Exception as e: over = 'circle_full' if 'circle_full' in str(e) else str(e)
    check('someone else can take the place first; the cap still refuses the next', (over, active()), ('circle_full', 2))
    check('and the turn is kept', line(), [3, 4])
    a.q(f"update circles set member_cap=4 where id='{CIRCLE}'")
    check('raising the cap offers every new place', jobs(), [3, 4])
    a.q(f"update circles set member_cap=3 where id='{CIRCLE}'")
    check('lowering it offers nothing', jobs(), [])
    a.q(f"update space_memberships set status='cancelled' where member_profile_id='{P[3]}'")
    leave(1)
    check('a cancelled membership loses its place in line', (jobs(), line()), ([4], [4]))
    a.q(f"update circles set member_cap={active()} where id='{CIRCLE}'"); pays(7); wait(7); pays(4, TIER2); wait(4, TIER2); jobs()
    a.q(f"update circles set member_cap=member_cap+2 where id='{CIRCLE}'")
    check('one person on two tiers gets one offer, so the next is not held up', jobs(), [4, 7])
    a.q(f"select leave_circle_place_line(id) from circle_place_waits where profile_id='{P[4]}'")
    check('a member who can never be added passes the place on', (jobs()[-1:], line()), ([7], [7]))
    wait(5)
    check('a member already inside is never put in line', line(), [7])
    pays(8); wait(8)
    check('a place that opened just before the wait was saved is offered at once', 8 in jobs(), True)

    # The opening and the wait at the same moment: whichever commits first, the place is offered.
    for i in range(10, 30):
        a.q(f"delete from circle_place_waits; delete from memberships; delete from notification_queue; update circles set member_cap=1 where id='{CIRCLE}'")
        join(9); pays(i); gate = threading.Barrier(2); errs = []
        def run(f, *x):
            gate.wait()
            try: f(*x)
            except Exception as e: errs.append(e)
        ts = [threading.Thread(target=run, args=x) for x in ((leave, 9, a), (wait, i, TIER, b))]
        [t.start() for t in ts]; [t.join() for t in ts]
        if errs: raise errs[0]
        if jobs() != [i]: raise AssertionError(f'race {i} missed the place')
    check('20 races: a place that opens as someone is turned away is offered exactly once', True, True)
    # Two waiting members added at the same moment for one place.
    for i in range(20):
        a.q(f"delete from memberships; update circles set member_cap=1 where id='{CIRCLE}'")
        gate = threading.Barrier(2); full = []
        def add(j, c):
            gate.wait()
            try: join(j, c)
            except Exception as e: full.append('circle_full' in str(e))
        ts = [threading.Thread(target=add, args=x) for x in ((30, a), (31, b))]
        [t.start() for t in ts]; [t.join() for t in ts]
        if active() != 1 or full != [True]: raise AssertionError((active(), full))
    check('20 races: two jobs for one place never go past the cap', True, True)
    print(f'{checks} checks passed')
