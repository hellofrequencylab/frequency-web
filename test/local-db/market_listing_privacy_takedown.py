"""Classifieds and Housing on a real, disposable PostgreSQL: exact places are unreadable with the public
key, and a staff takedown holds. No network, no shared database.

The three tables, their policies and later columns are the repo's own SQL; only their neighbours are
stand-ins. Section 1 records what the public key could read before 20270404040100.

Run:  PGFIX_DIR=/path/to/path-b/bin python3 test/local-db/market_listing_privacy_takedown.py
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

    print('1. before')
    check('the public key read a private pickup address', as_role('anon', 'select pickup_address from market_listings'), '1 Hidden Way')
    check('and a home street address', as_role('anon', 'select address_line from housing_listings'), '2 Hidden Way')

    print('2. after')
    mig = src('20270404040100'); a.q(mig); a.q(mig)
    for role in ('anon', 'authenticated'):
        for t, col in (('market_listings', 'pickup_address'), ('market_listings', 'latitude'), ('market_listings', 'longitude'), ('market_listings', 'claim_token'),
                       ('listings', 'latitude'), ('listings', 'longitude'), ('listings', 'claim_token'), ('housing_listings', 'address_line')):
            check(f'{role} cannot read {t}.{col}', as_role(role, f'select {col} from {t}', '42501'), '42501')
        check(f'{role} still reads the listing itself', (as_role(role, 'select title from market_listings'), as_role(role, 'select title from listings'), as_role(role, 'select listing_type from housing_listings')), ('Bike', 'Room', 'rental'))
    a.q('set role service_role'); check('the server still reads the address', a.q('select address_line from housing_listings'), '2 Hidden Way'); a.q('reset role')
    for role in ('anon', 'authenticated'):
        check(f'{role} cannot call the takedown', as_role(role, f"select marketplace_take_down_listing('{BIKE}')", '42501'), '42501')

    print('3. takedown')
    a.q('begin'); a.q('set local role service_role'); a.q(f"select marketplace_take_down_listing('{BIKE}')")
    got = {}
    t = threading.Thread(target=lambda: got.update(v=as_role('service_role', f"select marketplace_take_down_listing('{BIKE}')"))); t.start(); time.sleep(0.4)
    assert t.is_alive(), 'the second moderator did not wait for the first'
    a.q('commit'); t.join()
    check('two moderators at once: both succeed', got.get('v'), 'classified')
    check('closed, and every waiting report on it is settled', (a.q(f"select status from market_listings where id='{BIKE}'"), a.q(f"select count(*) from marketplace_reports where target_id='{BIKE}' and status='actioned'")), ('closed', '2'))
    check('a report on another listing is untouched', a.q(f"select status from marketplace_reports where target_id='{ROOM}'"), 'open')
    check('the server cannot reopen it for the lister', as_role('service_role', f"update market_listings set status='active' where id='{BIKE}'", 'P0001'), 'P0001')
    check('nor can the lister, by clearing the mark', as_role('authenticated', f"update market_listings set taken_down_at=null, status='active' where id='{BIKE}'", '42501'), '42501')
    check('a home comes down the same way', (as_role('service_role', f"select marketplace_take_down_listing('{ROOM}')"), a.q('select status from listings')), ('housing', 'closed'))
    check('a listing that is gone settles nothing', as_role('service_role', f"select marketplace_take_down_listing('{GONE}')"), None)
    a.q(f"insert into market_listings(id,author_id,title) values('{GONE}','{LISTER}','Lamp')")
    as_role('authenticated', f"update market_listings set status='closed' where id='{GONE}'"); as_role('authenticated', f"update market_listings set status='active' where id='{GONE}'")
    check('an ordinary close and reopen still works', a.q(f"select status from market_listings where id='{GONE}'"), 'active')
print(f'{passed} checks passed on real PostgreSQL')
