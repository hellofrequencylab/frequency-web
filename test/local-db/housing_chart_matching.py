"""Housing matching with birth charts on a real, disposable PostgreSQL. No network, no shared database.

The housing tables, helpers and match functions are the repo's own SQL; only their neighbours are stand-ins.

Run:  PGFIX_DIR=/path/to/path-b/bin python3 test/local-db/housing_chart_matching.py
"""
import json, os, re, sys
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
def fns(v, *names): return '\n'.join(cut(v, r'create or replace function public\.' + n + r'\(.*?\n\$\$;') for n in names)
def uid(k, n): return f'{k}0000000-0000-4000-8000-{n:012d}'
passed = 0
def check(label, got, want):
    global passed
    assert got == want, f'{label}: got {got!r}, wanted {want!r}'
    passed += 1; print('  ok ', label)
ANA, BEN, CAT, DEE, HOST = (uid('b', n) for n in range(1, 6))
auth = lambda p: p.replace('b', 'a', 1)
ROOM, WHOLE, FAR, BIKE = uid('d', 1), uid('d', 2), uid('d', 3), uid('e', 1)
BODIES = ('sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn')
def chart(*lons): return json.dumps({'v': 1, 'precision': 'date-only', 'bodies': {b: {'lon': l, 'sign': 'aries'} for b, l in zip(BODIES, lons)}})
CLICK, CLICK2 = chart(10, 10, 10, 10, 130, 0, 0), chart(130, 130, 130, 10, 130, 0, 0)
CLASH = chart(100, 100, 100, 100, 220, 0, 0)

with pgfix.database() as db:
    a, b = db.client(), db.client()
    a.q("""create table profiles(id uuid primary key, auth_user_id uuid unique, home_geocell_lat numeric(6,2), home_geocell_lng numeric(6,2));
      create table circles(id uuid primary key); create table entities(id uuid primary key);
      create schema if not exists private;
      create function private.get_my_profile_id() returns uuid language sql stable security definer as $$ select id from public.profiles where auth_user_id = auth.uid() $$;
      create table resonance_consent(profile_id uuid primary key, opted_in boolean, opted_out_as_target boolean default false);
      create table fake_neighbors(a uuid, b uuid, s double precision);
      create function resonance_neighbors(_p uuid, _k int) returns table(profile_id uuid, similarity double precision) language sql stable as $$ select b, s from public.fake_neighbors where a = _p limit _k $$;
      create table member_match_prefs(profile_id uuid primary key, astrology_opt_in boolean not null default false, birth_data jsonb, natal_chart jsonb);
      grant usage on schema public, auth, private to anon, authenticated, service_role; alter role service_role bypassrls;
      alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
      create function set_updated_at() returns trigger language plpgsql as $$ begin return new; end $$;""")
    a.q(table('20260607090000', 'market_listings'))
    for t in ('listings', 'housing_listings', 'housing_seeker_profiles'): a.q(table('20260815000100', t))
    a.q(cut('20261129000000', r'alter table public\.housing_listings\s+drop constraint if exists housing_listings_listing_type_check;')); a.q(cut('20261129000000', r'alter table public\.housing_listings\s+add constraint housing_listings_listing_type_check.*?;'))
    a.q("alter table housing_listings add column address_precision text not null default 'city'")
    a.q(table('20270345002500', 'housing_match_alerts'))
    v2 = src('20261133000000')
    a.q(v2[v2.index('create or replace function public.housing_safe_date'):v2.index('create or replace function public.housing_match_candidates')])
    a.q(fns('20270326000000', 'housing_safe_float', 'housing_aspect_score', 'housing_natal_compat'))
    old = src('20270326000000'); a.q(old[old.index('create or replace function public.housing_match_candidates'):old.index('-- Rollback')])
    for n, p in enumerate((ANA, BEN, CAT, DEE, HOST)):
        a.q(f"insert into profiles values('{p}','{auth(p)}',40.71,-74.00); insert into resonance_consent values('{p}',true)")
    a.q(f"insert into entities values('{ROOM}')")
    seeker = lambda p, extra="'{}'", lat=33.04, lng=-117.29, r=25000, lo=60000, hi=120000: a.q(
        f"insert into housing_seeker_profiles(profile_id,budget_min_cents,budget_max_cents,move_in_from,search_city,search_lat,search_lng,search_radius_m,preferences) values('{p}',{lo},{hi},'2027-02-01','Encinitas',{lat},{lng},{r},{extra})")
    for p in (ANA, BEN, CAT): seeker(p)
    seeker(DEE, """'{"arrangement":"private"}'""")
    def room(i, kind, space, lat=33.04, lng=-117.29, rent=100000, prec='neighborhood'):
        a.q(f"insert into listings(id,vertical,owner_profile_id,entity_id,title,city,latitude,longitude) values('{i}','housing','{HOST}','{ROOM}','Room','Encinitas',{lat},{lng})")
        a.q(f"insert into housing_listings(listing_id,listing_type,rent_cents,room_type,available_from,address_precision) values('{i}','{kind}',{rent},'{space}','2027-02-01','{prec}')")
    room(ROOM, 'roommate', 'private_room'); room(WHOLE, 'roommate_wanted', 'entire_place'); room(FAR, 'roommate', 'private_room', 40.71, -74.0)
    a.q(f"insert into market_listings(id,author_id,title) values('{BIKE}','{HOST}','Bike')")
    mig = src('20270404050000'); a.q(mig); a.q(mig)
    def prefs(p, birth, lons, on, astro='false'):
        a.q(f"""insert into member_match_prefs(profile_id,astrology_opt_in,birth_data,natal_chart,housing_chart_opt_in) values('{p}',{astro},{f"'{{\"date\":\"{birth}\"}}'" if birth else 'null'},{f"'{lons}'" if lons else 'null'},{on})
          on conflict (profile_id) do update set astrology_opt_in=excluded.astrology_opt_in, birth_data=excluded.birth_data, natal_chart=excluded.natal_chart, housing_chart_opt_in=excluded.housing_chart_opt_in""")
    def as_(p, sql, expect=None, role='authenticated'):
        b.q(f"reset role; select set_config('request.jwt.claim.sub','{auth(p) if p else ''}',false)"); b.q('set role ' + role)
        try: return b.q(sql, expect)
        finally: b.q('reset role')
    def pair(p, q, col='chart_fit'): return as_(p, f"select {col} from housing_roommate_matches(50) where profile_id='{q}'")
    def rm(p, i, col='chart_fit'): return as_(p, f"select {col} from housing_match_candidates(50) where listing_id='{i}'")
    def fits(p, i, q, col='chart_fit'): return as_(p, f"select {col} from housing_room_seekers('{i}',50) where profile_id='{q}'")

    print('1. nobody loses for leaving charts off')
    plain = pair(ANA, BEN, 'score'); check('a full practical fit with charts off', (plain, pair(ANA, BEN)), ('0.55', None))
    prefs(ANA, '1990-04-01', CLICK, 'true'); prefs(BEN, '1991-08-01', CLICK2, 'false', 'true')
    check('one switch on is not enough, whatever the general astrology switch says', (pair(ANA, BEN), pair(ANA, BEN, 'score')), (None, plain))
    print('2. both on')
    prefs(BEN, '1991-08-01', CLICK2, 'true')
    check('their charts click, and it is the same both ways', (pair(ANA, BEN), pair(BEN, ANA)), ('1', '1'))
    check('and it lifts the match both ways', (float(pair(ANA, BEN, 'score')) > float(plain), pair(ANA, BEN, 'score') == pair(BEN, ANA, 'score')), (True, True))
    prefs(CAT, '1992-01-01', CLASH, 'true')
    check('a hard pair ranks lower, stays listed and is not labelled', (pair(ANA, CAT), float(pair(ANA, CAT, 'score')) < float(plain)), (None, True))
    prefs(CAT, '1992-08-05', None, 'true'); check('no stored chart falls back to the Sun signs', pair(ANA, CAT), '1')
    prefs(CAT, None, CLICK2, 'true'); check('no birth date means no chart', pair(ANA, CAT), None)
    prefs(CAT, 'junk', CLICK2, 'true'); check('a broken birth date means no chart, not an error', pair(ANA, CAT), None)
    prefs(DEE, '1991-08-01', CLICK2, 'true'); check('someone after a place of their own is never chart matched', pair(ANA, DEE), None)
    check('budget, area and timing of a seeker stay withheld', as_(ANA, 'select count(budget_fit)+count(geo_fit)+count(timing_fit) from housing_roommate_matches(50)'), '0')
    print('3. rooms')
    prefs(HOST, '1991-08-01', CLICK2, 'true')
    check('a shared room counts charts', rm(ANA, ROOM), '1')
    check('a whole place never does', rm(ANA, WHOLE), None)
    check('a "looking for a roommate" listing is matched too', rm(ANA, WHOLE, 'budget_fit'), '1')
    check('near the place they searched, not their home', (rm(ANA, ROOM, 'geo_fit'), rm(ANA, FAR, 'geo_fit')), ('1', '0.1'))
    a.q(f"update housing_seeker_profiles set search_lat=33.20, search_radius_m=25000 where profile_id='{ANA}'"); near = rm(ANA, ROOM, 'geo_fit')
    a.q(f"update housing_seeker_profiles set search_radius_m=10000 where profile_id='{ANA}'")
    check('the distance they chose counts', (near, rm(ANA, ROOM, 'geo_fit')), ('1', '0.6'))
    a.q(f"update housing_seeker_profiles set search_lat=null, search_lng=null where profile_id='{ANA}'")
    check('with no search place, home is used', rm(ANA, FAR, 'geo_fit'), '1')
    a.q(f"update housing_seeker_profiles set search_lat=33.04, search_lng=-117.29, search_radius_m=25000 where profile_id='{ANA}'")
    a.q(f"update listings set latitude=33.0499, longitude=-117.2501 where id='{ROOM}'; update housing_listings set address_precision='city' where listing_id='{ROOM}'")
    a.q(f"update housing_seeker_profiles set search_lat=33.0, search_lng=-117.3, search_radius_m=1609 where profile_id='{ANA}'")
    check('a city only room is measured from its rounded point', rm(ANA, ROOM, 'geo_fit'), '1')
    a.q(f"update housing_seeker_profiles set search_lat=33.04, search_lng=-117.29, search_radius_m=25000 where profile_id='{ANA}'")
    print('4. who fits a room')
    check('the lister sees seekers with the same score and band', (fits(HOST, ROOM, ANA), fits(HOST, ROOM, ANA, 'score')), ('1', rm(ANA, ROOM, 'score')))
    check('nobody else can ask about that room', as_(BEN, f"select count(*) from housing_room_seekers('{ROOM}',50)"), '0')
    a.q(f"update listings set status='closed' where id='{ROOM}'"); check('a closed room lists nobody', as_(HOST, f"select count(*) from housing_room_seekers('{ROOM}',50)"), '0')
    a.q(f"update listings set status='active' where id='{ROOM}'")
    a.q(f"update housing_seeker_profiles set active=false where profile_id='{BEN}'"); check('someone who stopped looking is gone from both lists', (fits(HOST, ROOM, BEN, 'score'), pair(ANA, BEN, 'score')), (None, None))
    a.q(f"update housing_seeker_profiles set active=true where profile_id='{BEN}'")
    print('5. consent')
    a.q(f"update resonance_consent set opted_out_as_target=true where profile_id='{ANA}'"); check('muted: not shown to seekers or listers', (pair(BEN, ANA, 'score'), fits(HOST, ROOM, ANA, 'score')), (None, None))
    a.q(f"update resonance_consent set opted_in=false, opted_out_as_target=false where profile_id='{HOST}'")
    check('a lister who left matching sees nobody and is not matched', (as_(HOST, f"select count(*) from housing_room_seekers('{ROOM}',50)"), rm(ANA, ROOM, 'score')), ('0', None))
    a.q(f"update resonance_consent set opted_in=true where profile_id='{HOST}'")
    for f in ('housing_match_candidates(5)', 'housing_roommate_matches(5)', f"housing_room_seekers('{ROOM}',5)"): check('signed out cannot call ' + f.split('(')[0], as_(None, 'select * from ' + f, '42501', 'anon'), '42501')
    for f in ("housing_chart_term('{}','{}',now()::date,now()::date)", 'housing_match_score(1,1,1,1,1,1)', 'housing_distance_m(1,1,1,1)', 'housing_area_fit(1,1)', 'housing_chart_band(1)'):
        check('a member cannot call ' + f.split('(')[0], as_(ANA, 'select ' + f, '42501'), '42501')
    check('a perfect match is 100 percent and nothing known is low', (a.q('select housing_match_score(1,1,1,1,1,1)'), a.q('select housing_match_score(0,.5,.3,.5,.5,null)')), ('1', '0.25'))
    print('6. alerts and saves')
    alert = lambda k, e=None: a.q(f"insert into housing_match_alerts(recipient_profile_id,counterpart_profile_id,kind,score) values('{ANA}','{HOST}','{k}',0.7)", e)
    alert('room'); check('one room alert per pair', alert('room', '23505'), '23505'); check('an unknown kind is refused', alert('spam', '23514'), '23514')
    as_(ANA, f"insert into market_listing_saves(profile_id,listing_id) values('{ANA}','{BIKE}')")
    check('a save is private', (as_(ANA, 'select count(*) from market_listing_saves'), as_(BEN, 'select count(*) from market_listing_saves')), ('1', '0'))
    check('nobody saves for someone else', as_(BEN, f"insert into market_listing_saves(profile_id,listing_id) values('{ANA}','{BIKE}')", '42501'), '42501')
    check('signed out reads no saves', as_(None, 'select * from market_listing_saves', '42501', 'anon'), '42501')
    a.q(f"delete from market_listings where id='{BIKE}'"); check('deleting the listing clears its saves', a.q('select count(*) from market_listing_saves'), '0')
print(f'{passed} checks passed on real PostgreSQL')
