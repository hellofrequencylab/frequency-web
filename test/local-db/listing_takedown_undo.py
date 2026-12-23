"""Undoing a listing takedown on a real, disposable PostgreSQL. No network, no shared database.

The tables, policies and later columns are the repo's own SQL; only their neighbours are stand-ins.

Run:  PGFIX_DIR=/path/to/path-b/bin python3 test/local-db/listing_takedown_undo.py
"""
import os, re, sys, threading, time
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, os.environ.get('PGFIX_DIR', ''))
try:
    import pgfix
except ImportError:
    sys.exit('PGFIX_DIR must name the folder holding pgfix.py (the disposable Postgres helper).')
MIG = ROOT / 'supabase/migrations'
def src(v): return next(MIG.glob(v + '*.sql')).read_text()
def cut(v, pattern):
    m = re.search(pattern, src(v), re.I | re.S); assert m, (v, pattern); return m.group(0)
def table(v, name): return cut(v, r'create table if not exists public\.' + name + r'\b.*?\n\);')
def policy(v, name): return cut(v, r'create policy ' + name + r'\s.*?;\s*\n')
def alters(v, name): return '\n'.join(re.findall(r'alter table public\.' + name + r'\s+add column.*?;', src(v), re.I | re.S))
def uid(k, n): return f'{k}0000000-0000-4000-8000-{n:012d}'
LISTER, OTHER, AUTH = uid('b', 1), uid('b', 2), uid('a', 1)
OLD = uid('c', 2)
BIKE, ROOM, GONE = uid('c', 1), uid('d', 1), uid('e', 1)
passed = 0
def check(label, got, want):
    global passed
    assert got == want, f'{label}: got {got!r}, wanted {want!r}'
    passed += 1; print('  ok ', label)

with pgfix.database() as db:
    a, b = db.client(), db.client()
    a.q("""create table profiles(id uuid primary key, auth_user_id uuid unique);
      create table circles(id uuid primary key); create table entities(id uuid primary key);
      create function get_my_profile_id() returns uuid language sql stable security definer as $$ select id from profiles where auth_user_id = auth.uid() $$;
      create function get_my_web_role() returns text language sql stable as $$ select 'none'::text $$;
      grant usage on schema public, auth to anon, authenticated, service_role; alter role service_role bypassrls;
      alter default privileges in schema public grant all on tables to anon, authenticated, service_role;""")
    a.q(table('20260607090000', 'market_listings')); a.q(table('20260815000100', 'listings'))
    a.q(table('20260815000100', 'housing_listings')); a.q(table('20260815000100', 'marketplace_reports'))
    for t in ('market_listings', 'listings', 'housing_listings', 'marketplace_reports'): a.q(f'alter table {t} enable row level security')
    for t in ('market_listings', 'listings'):
        a.q(f'alter table {t} add column if not exists claim_token text, add column if not exists claimed_by uuid, add column if not exists claimed_at timestamptz')
    a.q(alters('20261129000000', 'housing_listings')); a.q(alters('20270111000000', 'housing_listings')); a.q(alters('20261144000000', 'market_listings'))
    a.q(policy('20260607090000', 'market_listings_select')); a.q(policy('20260607090000', 'market_listings_update'))
    a.q(policy('20260815000100', 'listings_select')); a.q(policy('20260818000200', 'listings_update')); a.q(policy('20260815000100', 'housing_listings_select'))
    a.q(src('20270129000000'))
    for t in ('listings', 'market_listings'): a.q(f'alter table {t} drop column if exists is_demo')
    a.q(f"insert into profiles values('{LISTER}','{AUTH}'),('{OTHER}',null); insert into entities values('{GONE}')")
    a.q(f"insert into market_listings(id,author_id,title,latitude,longitude,pickup_address) values('{BIKE}','{LISTER}','Bike',33.036987,-117.29,'1 Hidden Way')")
    a.q(f"insert into listings(id,vertical,owner_profile_id,entity_id,title,latitude,longitude) values('{ROOM}','housing','{LISTER}','{GONE}','Room',33.03,-117.29)")
    a.q(f"insert into housing_listings(listing_id,listing_type,address_precision,address_line) values('{ROOM}','rental','exact','2 Hidden Way')")
    a.q(f"insert into marketplace_reports(reporter_id,target_kind,target_id,reason) values('{OTHER}','listing','{BIKE}','Spam'),('{LISTER}','listing','{BIKE}','Spam'),('{OTHER}','listing','{ROOM}','Spam')")
    def as_role(role, sql, expect=None):
        b.q(f"reset role; select set_config('request.jwt.claim.sub','{AUTH if role == 'authenticated' else ''}',false)"); b.q('set role ' + role)
        try: return b.q(sql, expect)
        finally: b.q('reset role')

    a.q(src('20270404040100'))
    a.q(f"insert into market_listings(id,author_id,title) values('{OLD}','{LISTER}','Old takedown')")
    as_role('service_role', f"select marketplace_take_down_listing('{OLD}')")
    mig = src('20270404040300'); a.q(mig); a.q(mig)
    def one(t, i, col='status'): return a.q(f"select {col} from {t} where id='{i}'")
    def down(i): return as_role('service_role', f"select marketplace_take_down_listing('{i}')")
    def mark(t, i): return one(t, i, 'taken_down_at')
    def back(i, seen): return as_role('service_role', f"select marketplace_put_back_listing('{i}','{seen}')")
    M, L = 'market_listings', 'listings'

    print('1. who may')
    for role in ('anon', 'authenticated'):
        check(f'{role} cannot call the undo', as_role(role, f"select marketplace_put_back_listing('{BIKE}',now())", '42501'), '42501')
        check(f'{role} cannot read the kept status', as_role(role, 'select taken_down_from from market_listings', '42501'), '42501')
    check('a lister cannot write the kept status', as_role('authenticated', f"update market_listings set taken_down_from='active' where id='{BIKE}'", '42501'), '42501')

    print('2. it goes back the way the lister left it')
    for t, i, kind in ((M, BIKE, 'classified'), (L, ROOM, 'housing')):
        check(f'{kind}: a live one comes down', (down(i), one(t, i), one(t, i, 'taken_down_from')), (kind, 'closed', 'active'))
        seen = mark(t, i)
        check(f'{kind}: a second takedown keeps the first', (down(i), one(t, i, 'taken_down_from'), mark(t, i)), (kind, 'active', seen))
        check(f'{kind}: put back live', (back(i, seen), one(t, i), mark(t, i), one(t, i, 'taken_down_from')), ('active', 'active', None, None))
        check(f'{kind}: a replay changes nothing', (back(i, seen), one(t, i)), ('changed', 'active'))
        for own in ('closed', 'claimed'):
            a.q(f"update {t} set status='{own}' where id='{i}'"); down(i)
            check(f'{kind}: one the lister had {own} stays {own}', (back(i, mark(t, i)), one(t, i)), (own, own))
            a.q(f"update {t} set status='active' where id='{i}'"); down(i)
            as_role('service_role', f"update {t} set status='{own}' where id='{i}'")
            check(f'{kind}: one the lister {own} while it was down stays {own}', (back(i, mark(t, i)), one(t, i)), (own, own))
            a.q(f"update {t} set status='active' where id='{i}'")
        down(i); as_role('service_role', f"update {t} set title='New title' where id='{i}'")
        check(f'{kind}: editing the words while it is down does not close it', back(i, mark(t, i)), 'active')
    check('the settled reports stay settled', a.q("select count(*) from marketplace_reports where status='actioned'"), '3')
    check('a takedown with no recorded status goes back closed', (back(OLD, mark(M, OLD)), one(M, OLD)), ('closed', 'closed'))
    as_role('authenticated', f"update market_listings set status='active' where id='{OLD}'")
    check('and its lister can reopen it', one(M, OLD), 'active')

    print('3. two people at once')
    down(BIKE); first = mark(M, BIKE)
    a.q('begin'); a.q('set local role service_role'); a.q(f"select marketplace_put_back_listing('{BIKE}','{first}')")
    got = {}
    t = threading.Thread(target=lambda: got.update(v=back_b(first))); back_b = lambda s: as_role('service_role', f"select marketplace_put_back_listing('{BIKE}','{s}')")
    t.start(); time.sleep(0.4)
    assert t.is_alive(), 'the second person did not wait for the first'
    a.q('commit'); t.join()
    check('the second is told it changed', (got.get('v'), one(M, BIKE)), ('changed', 'active'))
    down(BIKE)
    check('an old page cannot undo a newer takedown', (back(BIKE, first), one(M, BIKE)), ('changed', 'closed'))
    check('the lister still cannot reopen it', as_role('service_role', f"update market_listings set status='active' where id='{BIKE}'", 'P0001'), 'P0001')
    seen = mark(M, BIKE); a.q(f"delete from market_listings where id='{BIKE}'")
    check('one the lister deleted has nothing to put back', back(BIKE, seen), None)
print(f'{passed} checks passed on real PostgreSQL')
