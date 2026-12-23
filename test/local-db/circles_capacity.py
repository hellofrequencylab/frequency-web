"""Circle capacity on a real, disposable PostgreSQL: the last place is taken once. No network, no shared database.

Two meters count Circles: a Space's Circles (space_circles) and the live Circles one member hosts
(circle_host). The tables are minimal stand-ins with real enum columns; the two functions and the
request table are the repo's own proposal, 20270402040300, loaded from its file.

Section 1 replays what the app did before, as two real sessions: count, count, write, write.
Section 2 applies the proposal, twice, and races real clients for the last place, proves the lock
waits and what a rollback frees, and retries the same request.
Section 3 moves existing Circles into a Space (20270402040500) and races a transfer against a create.

Run:  PGFIX_DIR=/path/to/path-b/bin python3 test/local-db/circles_capacity.py
"""
import os, sys, json, threading, time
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
STUDIO, SECOND, ROOTSP = uid('c', 1), uid('c', 2), uid('c', 9)  # Sample Studio, a second Space, the root Space (no Space)
EDITOR, EDITOR2, HOST, HOST2 = (uid('b', n) for n in (1, 2, 3, 4))
STARTER = uid('7', 1)

SCHEMA = """
create type circle_status as enum ('draft','forming','active','archived');
create type circle_type as enum ('in-person','online');
create table profiles(id uuid primary key);
create table spaces(id uuid primary key, type text not null default 'business');
create table circles(id uuid primary key default gen_random_uuid(), name text not null, about text, type circle_type not null default 'in-person',
  member_cap int default 20, status circle_status not null default 'forming', slug text not null unique, host_id uuid references profiles(id),
  member_count int not null default 0, primary_pillar text, origin_template_id uuid, space_id uuid references spaces(id), unlisted boolean not null default false,
  created_at timestamptz not null default now());
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
alter role service_role bypassrls;
"""

def build(db, apply=True):
    a = db.client(); a.q(SCHEMA)
    for p in (EDITOR, EDITOR2, HOST, HOST2): a.q(f"insert into profiles values('{p}')")
    a.q(f"insert into spaces(id) values('{STUDIO}'),('{SECOND}')")
    if apply:
        db.migration(a, 'circles_within_cap', ROOT); db.migration(a, 'circles_within_cap', ROOT)
        db.migration(a, 'circle_attach_within_cap', ROOT); db.migration(a, 'circle_attach_within_cap', ROOT)
    return a

def seed(a, space, n, status='draft', host=EDITOR, tag='seed'):
    for i in range(n):
        a.q(f"insert into circles(name,slug,status,host_id,space_id) values('{tag} {i}','{tag}-{space[-2:]}-{status}-{i}','{status}','{host}','{space}')")

def service(c): c.q('set role service_role'); return c
def create_sql(space, host, cap, slug, request=None, template=None, kind='in-person'):
    row = {'name': 'Morning Walkers', 'about': 'A sample Circle', 'type': kind, 'member_cap': 12, 'slug': slug, 'status': 'active', 'host_id': HOST2, 'member_count': 99}
    if template: row['origin_template_id'] = template
    return (f"select circle_draft_create_within_cap('{space}','{host}',{'null' if cap is None else cap},'{json.dumps(row)}'::jsonb,"
            f"{'null' if request is None else repr(request)})")
def create(c, *a, **k): return json.loads(c.q(create_sql(*a, **k)))
def publish_sql(circle, host, cap): return f"select circle_publish_within_cap('{circle}','{host}',{'null' if cap is None else cap})"
def publish(c, *a): return json.loads(c.q(publish_sql(*a)))
def attach_sql(circle, space, origin, cap): return f"select circle_attach_within_cap('{circle}','{space}',{'null' if origin is None else repr(origin)},{'null' if cap is None else cap})"
def attach(c, *a): return json.loads(c.q(attach_sql(*a)))
def live(a, space): return int(a.q(f"select count(*) from circles where space_id='{space}' and status in ('draft','forming','active')"))
def hosted(a, host): return int(a.q(f"select count(*) from circles where host_id='{host}' and status in ('forming','active')"))

def race(clients, sqls):
    """Run one statement per client at the same moment; return the parsed answers."""
    out = [None] * len(clients); gate = threading.Barrier(len(clients))
    def run(i):
        gate.wait(); out[i] = json.loads(clients[i].q(sqls[i]))
    ts = [threading.Thread(target=run, args=(i,)) for i in range(len(clients))]
    for t in ts: t.start()
    for t in ts: t.join()
    return out

def held(first, second_sql, second, finish):
    """`first` holds the lock in an open transaction. Start `second`, show it waits, then `finish` the first."""
    box = {}
    t = threading.Thread(target=lambda: box.update(r=json.loads(second.q(second_sql))))
    t.start(); time.sleep(0.6); waited = t.is_alive()
    first.q(finish); t.join()
    return waited, box['r']

def before():
    print('1. BEFORE the proposal: count in one request, write in the next (two real sessions)')
    with pgfix.database() as db:
        a = build(db, apply=False); seed(a, STUDIO, 4)
        x, y = service(db.client()), service(db.client())
        cap = 5
        seen = [int(c.q(f"select count(*) from circles where space_id='{STUDIO}' and status in ('draft','forming','active')")) for c in (x, y)]
        check('both requests count 4 of 5 and pass the check', (seen, [n + 1 <= cap for n in seen]), ([4, 4], [True, True]))
        for i, c in enumerate((x, y)):
            c.q(f"insert into circles(name,slug,status,host_id,space_id) values('New','new-{i}','draft','{EDITOR}','{STUDIO}')")
        check('DEFECT a Space on 5 Circles ends on 6', live(a, STUDIO), 6)
        seed(a, SECOND, 2, host=HOST)  # two drafts for one free Host (1 live Circle allowed)
        drafts = [r[0] for r in a.rows(f"select id from circles where host_id='{HOST}' order by slug")]
        seen = [int(c.q(f"select count(*) from circles where host_id='{HOST}' and status in ('forming','active') and id <> '{d}'")) for c, d in zip((x, y), drafts)]
        for c, d in zip((x, y), drafts): c.q(f"update circles set status='active' where id='{d}'")
        check('DEFECT a free member with 1 live Circle allowed ends hosting 2', (seen, hosted(a, HOST)), ([0, 0], 2))

def after():
    print('2. AFTER the proposal (applied twice)')
    with pgfix.database() as db:
        a = build(db)
        check('applied twice: one of each function', a.q("select count(*) from pg_proc where proname in ('circle_draft_create_within_cap','circle_publish_within_cap')"), '2')
        for role in ('anon', 'authenticated'):
            c = db.client(); c.q(f'set role {role}')
            c.q(create_sql(STUDIO, EDITOR, 5, 'nope'), '42501'); c.q(publish_sql(uid('e', 1), HOST, 1), '42501')
            c.q('select count(*) from circle_create_requests', '42501')
        check('signed out and signed in: neither function nor the request table is reachable', True, True)

        print('   a Space\'s Circles (space_circles)')
        seed(a, STUDIO, 3); seed(a, STUDIO, 2, status='archived', tag='old')
        s = service(db.client())
        r = create(s, STUDIO, EDITOR, 5, 'walkers')
        row = a.rows(f"select status, host_id, member_count, type, space_id, name from circles where id='{r['id']}'")[0]
        check('under the cap: created as a draft owned by the caller, whatever the payload claimed',
              (r['status'], row), ('created', ('draft', EDITOR, '0', 'in-person', STUDIO, 'Morning Walkers')))
        check('archived Circles do not count: 4 of 5 used', live(a, STUDIO), 4)

        clients = [service(db.client()) for _ in range(6)]
        got = race(clients, [create_sql(STUDIO, EDITOR if i % 2 else EDITOR2, 5, f'last-{i}') for i in range(6)])
        check('six clients for the last place: one is created, five are told the Space is full',
              (sorted(g['status'] for g in got), live(a, STUDIO)), (['created'] + ['over_cap'] * 5, 5))
        check('the refusal carries the count that filled the quota', {g.get('used') for g in got if g['status'] == 'over_cap'}, {5})
        check('at the cap: one more is refused and nothing is written', (create(s, STUDIO, EDITOR, 5, 'one-more')['status'], live(a, STUDIO)), ('over_cap', 5))
        check('no cap passed (gates off, unlimited plan): written', (create(s, STUDIO, EDITOR, None, 'unlimited')['status'], live(a, STUDIO)), ('created', 6))
        check('over the number after a downgrade: a new one is refused, every Circle stays', (create(s, STUDIO, EDITOR, 3, 'after-downgrade')['status'], live(a, STUDIO)), ('over_cap', 6))

        print('   the lock waits, and a rollback frees the place')
        x, y, z = (service(db.client()) for _ in range(3))
        x.q('begin'); check('first request takes the last place, not yet committed', create(x, SECOND, EDITOR, 1, 'second-a')['status'], 'created')
        check('a different Space is not held up by it', create(z, STUDIO, EDITOR, None, 'meanwhile')['status'], 'created')
        waited, r = held(x, create_sql(SECOND, EDITOR2, 1, 'second-b'), y, 'rollback')
        check('second request waits; the first rolls back; the second gets the place', (waited, r['status'], live(a, SECOND)), (True, 'created', 1))
        check('the rolled-back Circle and nothing of it exists', a.q("select count(*) from circles where slug='second-a'"), '0')
        a.q(f"delete from circles where space_id='{SECOND}'")
        x.q('begin'); create(x, SECOND, EDITOR, 1, 'second-c')
        waited, r = held(x, create_sql(SECOND, EDITOR2, 1, 'second-d'), y, 'commit')
        check('second request waits; the first commits; the second is refused', (waited, r, live(a, SECOND)), (True, {'status': 'over_cap', 'used': 1}, 1))

        print('   the same request again')
        a.q(f"delete from circles where space_id='{SECOND}'")
        first = create(s, SECOND, EDITOR, 2, 'keyed', request='req-0001-sample')
        again = create(s, SECOND, EDITOR, 2, 'keyed-x7q', request='req-0001-sample')
        check('retry with the same key: the first Circle comes back, nothing is written', (first['status'], again, live(a, SECOND)), ('created', {'status': 'replayed', 'id': first['id']}, 1))
        create(s, SECOND, EDITOR, 2, 'fills-it')
        check('retry after the Space filled: still the first Circle, not a refusal', create(s, SECOND, EDITOR, 2, 'keyed-9zz', request='req-0001-sample'), {'status': 'replayed', 'id': first['id']})
        got = race([x, y, z], [create_sql(STUDIO, EDITOR, None, f'double-tap-{i}', request='req-0002-double-tap') for i in range(3)])
        check('three taps of one request at once: one Circle', (sorted(g['status'] for g in got), len({g['id'] for g in got}), a.q("select count(*) from circles where slug like 'double-tap-%'")), (['created', 'replayed', 'replayed'], 1, '1'))
        check('the same key from another person, or for another Space, is refused',
              (create(s, SECOND, EDITOR2, None, 'theirs', request='req-0001-sample')['status'], create(s, STUDIO, EDITOR, None, 'elsewhere', request='req-0001-sample')['status']),
              ('request_mismatch', 'request_mismatch'))
        prog = create(s, STUDIO, EDITOR, None, 'wildheart-abc123', template=STARTER)
        check('an Academy Starter retried with its derived slug: the same draft', create(s, STUDIO, EDITOR, 1, 'wildheart-abc123', template=STARTER), {'status': 'replayed', 'id': prog['id']})
        check('that slug from another person, another Space, or with no Starter is not theirs to reopen',
              (create(s, STUDIO, EDITOR2, None, 'wildheart-abc123', template=STARTER)['status'], create(s, SECOND, EDITOR, None, 'wildheart-abc123', template=STARTER)['status'],
               create(s, STUDIO, EDITOR, None, 'wildheart-abc123')['status']), ('slug_taken', 'slug_taken', 'slug_taken'))
        a.q(f"update circles set status='active' where id='{prog['id']}'")
        check('once published, the derived slug never reopens it as a draft', create(s, STUDIO, EDITOR, None, 'wildheart-abc123', template=STARTER)['status'], 'slug_taken')

        print('   a failed write leaves nothing behind')
        n, k = live(a, STUDIO), int(a.q('select count(*) from circle_create_requests'))
        s.q(create_sql(STUDIO, EDITOR, None, 'bad-type', request='req-0003-fails', kind='by-post'), '22P02')
        check('a write that fails inside: no Circle, no request row', (live(a, STUDIO), int(a.q('select count(*) from circle_create_requests'))), (n, k))
        check('the same key then succeeds with a good request', create(s, STUDIO, EDITOR, None, 'good-type', request='req-0003-fails')['status'], 'created')
        s.q('begin'); r = create(s, STUDIO, EDITOR, None, 'app-fails-after', request='req-0004-app-fails'); s.q('rollback')
        check('the caller\'s transaction rolls back after the write: no Circle, no request row, the key is free',
              (r['status'], a.q("select count(*) from circles where slug='app-fails-after'"), a.q("select count(*) from circle_create_requests where request_key='req-0004-app-fails'")), ('created', '0', '0'))
        s.q(create_sql(STUDIO, EDITOR, 5, ''), '22023'); s.q(create_sql(STUDIO, EDITOR, 5, 'short-key', request='abc'), '22023')
        check('a missing slug or a too-short key is refused before anything is read', True, True)

        print('   the live Circles one member hosts (circle_host)')
        a.q('delete from circles')
        seed(a, STUDIO, 3, host=HOST, tag='draft'); seed(a, SECOND, 1, host=HOST2, tag='other')
        d = [r[0] for r in a.rows(f"select id from circles where host_id='{HOST}' order by slug")]
        other = a.q(f"select id from circles where host_id='{HOST2}'")
        check('someone else\'s draft, and a Circle that does not exist', (publish(s, other, HOST, 1)['status'], publish(s, uid('e', 99), HOST, 1)['status']), ('not_host', 'not_found'))
        got = race([x, y, z], [publish_sql(c, HOST, 1) for c in d])
        check('a free member publishes three drafts at once: one goes live', (sorted(g['status'] for g in got), hosted(a, HOST)), (['over_cap', 'over_cap', 'published'], 1))
        won = next(g['id'] for g in got if g['status'] == 'published'); lost = [c for c in d if c != won]
        check('publishing the live one again: answered as already done, at the cap', publish(s, won, HOST, 1), {'status': 'replayed', 'id': won})
        check('another draft is still refused, and stays a draft', (publish(s, lost[0], HOST, 1), a.q(f"select status from circles where id='{lost[0]}'")), ({'status': 'over_cap', 'used': 1}, 'draft'))
        check('Crew allowance of 5: the next two go live', ([publish(s, c, HOST, 5)['status'] for c in lost], hosted(a, HOST)), (['published', 'published'], 3))
        check('over the number after a downgrade: nothing new, nothing taken away', hosted(a, HOST), 3)

        a.q(f"update circles set status='draft' where host_id='{HOST}'")
        x.q('begin'); check('first publish holds the Host\'s lock', publish(x, d[0], HOST, 1)['status'], 'published')
        check('another Host is not held up by it', publish(z, other, HOST2, 1)['status'], 'published')
        waited, r = held(x, publish_sql(d[1], HOST, 1), y, 'rollback')
        check('second publish waits; the first rolls back; the second goes live and the first is still a draft',
              (waited, r['status'], a.q(f"select status from circles where id='{d[0]}'"), hosted(a, HOST)), (True, 'published', 'draft', 1))
        x.q('begin'); publish(x, d[2], HOST, None)
        waited, r = held(x, publish_sql(d[2], HOST, 1), y, 'commit')
        check('the same Circle published from two tabs: the second is answered as already done', (waited, r), (True, {'status': 'replayed', 'id': d[2]}))

def transfers():
    print('3. Moving a Circle into a Space (20270402040500, applied twice): the same lock as a create')
    with pgfix.database() as db:
        a = build(db); s = service(db.client()); x, y, z = (service(db.client()) for _ in range(3))
        a.q(f"insert into spaces(id,type) values('{ROOTSP}','root')")
        for role in ('anon', 'authenticated'):
            c = db.client(); c.q(f'set role {role}'); c.q(attach_sql(uid('e', 1), STUDIO, None, 5), '42501')
        check('signed out and signed in: the function is not reachable', True, True)
        def own(n, status='active', space=ROOTSP, host=HOST):
            return a.q(f"insert into circles(name,slug,status,host_id,space_id) values('Own {n}','own-{n}','{status}','{host}','{space}') returning id")

        print('   before: the earlier write asked nothing')
        seed(a, SECOND, 2); c0 = own('unasked')
        a.q(f"update circles set space_id='{SECOND}' where id='{c0}'")
        check('DEFECT a plain move puts a third Circle into a Space allowed two', live(a, SECOND), 3)
        a.q(f"delete from circles where space_id='{SECOND}'")

        seed(a, STUDIO, 3)
        c1, c2, c3 = own(1), own(2), own(3)
        check('under the cap: attached, and only its Space changed', (attach(s, c1, STUDIO, ROOTSP, 5), a.rows(f"select space_id, host_id, status from circles where id='{c1}'")[0]),
              ({'status': 'attached'}, (STUDIO, HOST, 'active')))
        check('the same move again: already there, no second place used', (attach(s, c1, STUDIO, ROOTSP, 5), live(a, STUDIO)), ({'status': 'replayed'}, 4))

        got = race([x, y], [attach_sql(c2, STUDIO, ROOTSP, 5), create_sql(STUDIO, EDITOR, 5, 'racing-create')])
        check('a transfer and a create for the last place: one gets it, the other is told the Space is full',
              (sorted(g['status'] for g in got) in (['attached', 'over_cap'], ['created', 'over_cap']), live(a, STUDIO)), (True, 5))
        loser_is_transfer = got[0]['status'] == 'over_cap'
        check('whichever lost wrote nothing', (a.q(f"select space_id from circles where id='{c2}'") == ROOTSP, a.q("select count(*) from circles where slug='racing-create'")),
              (loser_is_transfer, '0' if not loser_is_transfer else '1'))
        a.q(f"delete from circles where slug='racing-create'"); a.q(f"update circles set space_id='{ROOTSP}' where id='{c2}'")
        got = race([x, y, z], [attach_sql(c, STUDIO, ROOTSP, 5) for c in (c2, c3, own(4))])
        check('three transfers for the last place: one is attached', (sorted(g['status'] for g in got), live(a, STUDIO)), (['attached', 'over_cap', 'over_cap'], 5))
        check('the refusal carries the count that filled the quota', {g.get('used') for g in got if g['status'] == 'over_cap'}, {5})

        print('   the lock is the create\'s lock: each waits for the other')
        a.q(f"delete from circles where space_id='{SECOND}'"); t1, t2 = own(5), own(6)
        x.q('begin'); check('a create takes the last place, not yet committed', create(x, SECOND, EDITOR, 1, 'holds-it')['status'], 'created')
        waited, r = held(x, attach_sql(t1, SECOND, ROOTSP, 1), y, 'commit')
        check('the transfer waits; the create commits; the transfer is refused and the Circle stays put',
              (waited, r, a.q(f"select space_id from circles where id='{t1}'")), (True, {'status': 'over_cap', 'used': 1}, ROOTSP))
        a.q(f"delete from circles where space_id='{SECOND}'")
        x.q('begin'); check('a transfer takes the last place, not yet committed', attach(x, t1, SECOND, ROOTSP, 1)['status'], 'attached')
        waited, r = held(x, create_sql(SECOND, EDITOR, 1, 'waits-for-transfer'), y, 'rollback')
        check('the create waits; the transfer rolls back; the create gets the place and the Circle never moved',
              (waited, r['status'], a.q(f"select space_id from circles where id='{t1}'"), live(a, SECOND)), (True, 'created', ROOTSP, 1))
        x.q('begin'); attach(x, t2, STUDIO, ROOTSP, None)
        check('a transfer into another Space is not held up by it', create(z, SECOND, EDITOR, None, 'other-space-free')['status'], 'created')
        x.q('rollback')

        print('   what is and is not counted')
        old = own(7, status='archived')
        check('an archived Circle is not counted, so a full Space still takes it', (live(a, STUDIO), attach(s, old, STUDIO, ROOTSP, 5), live(a, STUDIO)), (5, {'status': 'attached'}, 5))
        check('no cap passed: attached', attach(s, t2, STUDIO, ROOTSP, None)['status'], 'attached')
        check('over the number after a downgrade: a new one is refused, every Circle stays', (attach(s, t1, STUDIO, ROOTSP, 3)['status'], live(a, STUDIO)), ('over_cap', 6))
        check('a Circle that left the Space the caller read it in: nothing written', (attach(s, t1, SECOND, STUDIO, None), a.q(f"select space_id from circles where id='{t1}'")), ({'status': 'moved'}, ROOTSP))
        check('a Circle that does not exist', attach(s, uid('e', 404), STUDIO, None, 5), {'status': 'not_found'})
        s.q(attach_sql(t1, STUDIO, ROOTSP, 5).replace(f"'{STUDIO}'", 'null', 1), '22023')
        check('a missing destination is refused before anything is read', True, True)

if __name__ == '__main__':
    before(); after(); transfers(); print(f'{passed} checks passed on real PostgreSQL')
