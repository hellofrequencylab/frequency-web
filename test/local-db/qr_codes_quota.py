"""QR Studio on a real, disposable PostgreSQL: quota races, retargeting while people scan, scan totals.

Run:  PGFIX_DIR=<path-b>/bin python3 test/local-db/qr_codes_quota.py
Every row is invented. The database is local, on a unix socket, and dropped at the end. The tables come
from the repo's own migrations; only the tables those point at are stubs.
"""
import json, os, sys, threading, uuid
from pathlib import Path

if not os.environ.get('PGFIX_DIR'):
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, os.environ['PGFIX_DIR'])
import pgfix

ROOT = Path(__file__).resolve().parents[2]
SCHEMA = [
    'qr_codes_dynamic_links', 'member_qr_codes', 'qr_scan_geo', 'qr_action_destinations', 'qr_scan_medium',
    'qr_source_passthrough', 'entry_points', 'entry_point_ab', 'qr_page_folders',
    'qr_codes_owner_purpose_full_unique', 'qr_space_id_splash',
]
STUBS = """
create table public.profiles (id uuid primary key default gen_random_uuid());
create table public.nodes (id uuid primary key default gen_random_uuid());
create table public.partners (id uuid primary key default gen_random_uuid());
create table public.circles (id uuid primary key default gen_random_uuid());
create table public.events (id uuid primary key default gen_random_uuid());
create table public.zap_config (action_type text primary key, zaps_amount int, daily_cap int, description text);
create table public.spaces (id uuid primary key default gen_random_uuid(), type text not null, plan text,
  created_at timestamptz not null default now());
create function public.set_updated_at() returns trigger language plpgsql as
  $f$ begin new.updated_at = clock_timestamp(); return new; end $f$;
"""
checks = 0


def check(name, got, want):
    global checks
    assert got == want, f'{name}: got {got!r}, wanted {want!r}'
    checks += 1
    print(f'ok  {name}')


def codes(*slugs, target='/events'):
    return json.dumps([{'slug': s, 'title': s.title(), 'target_url': target} for s in slugs])


def create(client, space, owner, cap, payload):
    sql = "select public.qr_codes_create_within_cap({}, '{}', {}, '{}')".format(
        f"'{space}'" if space else 'null', owner, 'null' if cap is None else cap, payload)
    return json.loads(client.q(sql))


def race(first, second):
    """Hold the first call's transaction open, prove the second one waits, then let it through."""
    (a, call_a), (b, call_b) = first, second
    out = {}
    a.q('begin')
    out['a'] = call_a(a)
    t = threading.Thread(target=lambda: out.__setitem__('b', call_b(b)))
    t.start()
    t.join(0.4)
    waited = t.is_alive()
    a.q('commit')
    t.join(10)
    return out['a'], out['b'], waited


with pgfix.database() as db:
    a, b = db.client(), db.client()
    a.q(STUBS)
    for suffix in SCHEMA:
        db.migration(a, suffix, ROOT)
    # Single statements from larger files: the trigger that files a code with no Space under the root Space.
    for name, start, end in [
        ('20260712030000', 'create or replace function public.default_space_id_to_root()', '\n$$;'),
        ('20260714010000', 'create trigger qr_codes_default_space_id', ';'),
        # The retired seven-argument recorder, dropped later in the real history.
        ('20270104000000', 'drop function if exists public.record_qr_scan(', ';'),
    ]:
        text = next(ROOT.glob(f'supabase/migrations/{name}_*.sql')).read_text()
        at = text.index(start)
        a.q(text[at:text.index(end, at) + len(end)])

    owner, other = (a.q('insert into public.profiles default values returning id') for _ in range(2))
    root = a.q("insert into public.spaces (type) values ('root') returning id")
    studio, second = (a.q("insert into public.spaces (type, plan) values ('business','business') returning id") for _ in range(2))
    held = lambda s: int(a.q(f"select count(*) from public.qr_codes where space_id='{s}'"))

    # 1. The defect, as the app wrote it: count in one request, insert in the next.
    seen = [int(c.q(f"select count(*) from public.qr_codes where space_id='{second}'")) for c in (a, b)]
    for c, slug, n in ((a, 'old-a', seen[0]), (b, 'old-b', seen[1])):
        if n < 1:
            c.q(f"insert into public.qr_codes (space_id,slug,title,target_url) values ('{second}','{slug}','x','/x')")
    check('DEFECT REPRODUCED: separate count and insert puts 2 codes in a 1-code quota', held(second), 2)
    a.q(f"delete from public.qr_codes where space_id='{second}'")

    db.migration(a, 'qr_codes_create_within_cap', ROOT)
    db.migration(a, 'qr_codes_create_within_cap', ROOT)
    check('the migration can be run twice', a.q("select count(*) from pg_proc where proname='qr_codes_create_within_cap'"), '1')

    # 2. The last place, single against single, then batch against single.
    create(a, studio, owner, 3, codes('one', 'two'))
    x, y, waited = race((a, lambda c: create(c, studio, owner, 3, codes('last-a'))),
                        (b, lambda c: create(c, studio, other, 3, codes('last-b'))))
    check('two singles for the last place: the second waits', waited, True)
    check('two singles for the last place: one wins, one is refused', (x['status'], y['status'], y['used']), ('created', 'over_cap', 3))
    check('the Space holds exactly its quota', held(studio), 3)

    create(a, second, owner, 26, codes('s-0'))
    batch = [f'b-{i}' for i in range(25)]
    x, y, waited = race((a, lambda c: create(c, second, owner, 26, codes(*batch))),
                        (b, lambda c: create(c, second, other, 26, codes('late'))))
    check('a batch that fills the quota refuses the single behind it', (x['status'], len(x['ids']), y['status'], waited), ('created', 25, 'over_cap', True))
    check('a batch that does not fit writes none of its rows', (create(b, second, owner, 27, codes('p', 'q'))['status'], held(second)), ('over_cap', 26))

    # Eight clients at once, one place.
    third = a.q("insert into public.spaces (type) values ('business') returning id")
    crowd, got = [db.client() for _ in range(8)], []
    ts = [threading.Thread(target=lambda c=c, i=i: got.append(create(c, third, owner, 1, codes(f'crowd-{i}'))['status'])) for i, c in enumerate(crowd)]
    [t.start() for t in ts]; [t.join(15) for t in ts]
    check('eight clients, one place: one code', (sorted(got), held(third)), (['created'] + ['over_cap'] * 7, 1))

    # 3. Different Spaces do not wait for each other.
    fourth = a.q("insert into public.spaces (type) values ('business') returning id")
    x, y, waited = race((a, lambda c: create(c, studio, owner, 9, codes('free-a'))),
                        (b, lambda c: create(c, fourth, owner, 9, codes('free-b'))))
    check('two Spaces do not block each other', (x['status'], y['status'], waited), ('created', 'created', False))

    # 4. A retry after a lost answer, including two copies in flight.
    x, y, _ = race((a, lambda c: create(c, fourth, owner, 3, codes('r-1', 'r-2'))),
                   (b, lambda c: create(c, fourth, owner, 3, codes('r-1', 'r-2'))))
    check('the same batch sent twice at once writes once and returns the same ids', (y['status'], x['ids'] == y['ids'], held(fourth)), ('replayed', True, 3))
    check('a retry still answers when the quota is full', create(b, fourth, owner, 0, codes('r-1', 'r-2'))['status'], 'replayed')
    check('the same links with a new destination are refused', create(b, fourth, owner, None, codes('r-1', 'r-2', target='/other'))['status'], 'slug_taken')
    check('another member cannot replay them', create(b, fourth, other, None, codes('r-1', 'r-2'))['status'], 'slug_taken')
    check('another Space cannot take a used link', create(b, studio, owner, None, codes('r-1'))['status'], 'slug_taken')
    x, y, waited = race((a, lambda c: create(c, studio, owner, None, codes('same'))),
                        (b, lambda c: create(c, second, owner, None, codes('fresh', 'same'))))
    check('two Spaces racing for one short link: one wins and the other batch writes nothing',
          (x['status'], y['status'], a.q("select count(*) from public.qr_codes where slug='fresh'")), ('created', 'slug_taken', '0'))

    # 5. Personal codes count the member, not their Spaces, and land in the root Space.
    x, y, waited = race((a, lambda c: create(c, None, owner, 1, codes('me-a'))),
                        (b, lambda c: create(c, None, owner, 1, codes('me-b'))))
    check('two personal codes for the last place: one', (x['status'], y['status'], waited), ('created', 'over_cap', True))
    check('a personal code is filed under the root Space', a.q("select space_id from public.qr_codes where slug='me-a'"), root)
    check('a personal retry is recognised', create(b, None, owner, 1, codes('me-a'))['status'], 'replayed')

    # 6. Browser roles cannot call it.
    for role in ('anon', 'authenticated'):
        b.q(f'set role {role}')
        b.q(f"select public.qr_codes_create_within_cap('{studio}','{owner}',null,'{codes('nope')}')", expect='42501')
        b.q('reset role')
    check('browser roles are refused', a.q("select count(*) from public.qr_codes where slug='nope'"), '0')

    # 7. Retargeting. A scan touches updated_at, so a save keyed on it lost to any scan in between.
    code = a.q("select id from public.qr_codes where slug='one'")
    opened = a.q(f"select updated_at from public.qr_codes where id='{code}'")
    b.q(f"select public.record_qr_scan('{code}')")
    save = lambda where, space=studio, target='/new': f"with u as (update public.qr_codes set target_url='{target}' where id='{code}' and space_id='{space}' and {where} returning 1) select count(*) from u"
    check('DEFECT REPRODUCED: one scan makes a save keyed on updated_at change nothing', a.q(save(f"updated_at='{opened}'")), '0')
    check('another Space cannot retarget the code', a.q(save("target_url='/events'", space=second)), '0')
    a.q(f"update public.spaces set plan='free' where id='{studio}'")
    check('after a downgrade nothing more can be added', create(a, studio, owner, 0, codes('more'))['status'], 'over_cap')
    check('after a downgrade a save keyed on the destination still lands', a.q(save("target_url='/events'")), '1')
    check('a second editor holding the old destination changes nothing', b.q(save("target_url='/events'", target='/clash')), '0')
    check('the printed slug still resolves, to the new place', a.rows("select active, target_url from public.qr_codes where slug='one'"), [('t', '/new')])

    studio_before = held(studio)
    # 8. Totals: eight clients, 25 opens each, every third one a tap.
    def scans(c, n):
        for i in range(25):
            c.q(f"select public.record_qr_scan('{code}', p_medium => '{'nfc' if (n + i) % 3 == 0 else 'qr'}')")
    ts = [threading.Thread(target=scans, args=(c, n)) for n, c in enumerate(crowd)]
    [t.start() for t in ts]; [t.join(30) for t in ts]
    rows = a.rows(f"""select count(*), count(*) filter (where medium='qr') + count(*) filter (where medium='nfc'),
      (select scan_count from public.qr_codes where id='{code}') from public.qr_scans where qr_code_id='{code}'""")
    check('200 opens at once plus the first: rows, scans plus taps and the counter agree', rows, [('201', '201', '201')])
    a.q('begin'); a.q(f"select public.record_qr_scan('{code}')"); a.q('rollback')
    check('an open that fails leaves neither a row nor a count', a.q(f"select scan_count - (select count(*) from public.qr_scans where qr_code_id='{code}') from public.qr_codes where id='{code}'"), '0')
    check('an anonymous open stores no person', a.q(f"select count(profile_id) from public.qr_scans where qr_code_id='{code}'"), '0')

    # 9. The Collective number, one below, at and above, and a Space that moves Business -> Collective -> Business.
    #    The plan is the app's to read (spaceCodeLimit); the database is handed the number: 3 for Business, 5 for Collective.
    BUSINESS, COLLECTIVE = 3, 5
    moving = a.q("insert into public.spaces (type, plan) values ('business', 'business') returning id")
    create(a, moving, owner, BUSINESS, codes('m-1', 'm-2', 'm-3'))
    check('Business at 3: the fourth is refused', (lambda r: (r['status'], r['used']))(create(b, moving, other, BUSINESS, codes('m-4'))), ('over_cap', 3))
    a.q(f"update public.spaces set plan='collective' where id='{moving}'")
    check('moved to Collective: the fourth is added', (create(b, moving, other, COLLECTIVE, codes('m-4'))['status'], held(moving)), ('created', 4))
    check('Collective at 4: a batch of two does not fit and writes nothing', (create(a, moving, owner, COLLECTIVE, codes('m-5', 'm-6'))['status'], held(moving)), ('over_cap', 4))
    x, y, waited = race((a, lambda c: create(c, moving, owner, COLLECTIVE, codes('m-5a'))),
                        (b, lambda c: create(c, moving, other, COLLECTIVE, codes('m-5b'))))
    check('Collective at 4, two clients for the fifth: one is created, one waits and is refused at 5', (x['status'], y['status'], y['used'], waited), ('created', 'over_cap', 5, True))
    for cl in (a, b):
        check('Collective at 5: the sixth is refused, from either client', (lambda r: (r['status'], r['used']))(create(cl, moving, owner, COLLECTIVE, codes('m-6'))), ('over_cap', 5))
    check('Collective holds exactly 5', held(moving), 5)
    check('the code that won the fifth place answers a retry at 5', create(b, moving, owner, COLLECTIVE, codes('m-5a'))['status'], 'replayed')
    a.q(f"update public.spaces set plan='business' where id='{moving}'")
    check('moved back to Business holding 5: nothing is added and nothing is removed', (lambda r: (r['status'], r['used'], held(moving)))(create(a, moving, owner, BUSINESS, codes('m-7'))), ('over_cap', 5, 5))
    a.q("delete from public.qr_codes where slug in ('m-5a', 'm-4')")
    check('back on Business at 3 after removing two: still full', (lambda r: (r['status'], r['used']))(create(b, moving, other, BUSINESS, codes('m-7'))), ('over_cap', 3))
    a.q("delete from public.qr_codes where slug='m-3'")
    check('back on Business at 2: the third place opens again', (create(b, moving, other, BUSINESS, codes('m-7'))['status'], held(moving)), ('created', 3))
    # Above the number: a Space found holding 6 (one written before the cap existed) on Collective.
    over = a.q("insert into public.spaces (type, plan) values ('business', 'collective') returning id")
    create(a, over, owner, None, codes('o-1', 'o-2', 'o-3', 'o-4', 'o-5', 'o-6'))
    check('Collective holding 6: the seventh is refused and all six are kept', (lambda r: (r['status'], r['used'], held(over)))(create(b, over, owner, COLLECTIVE, codes('o-7'))), ('over_cap', 6, 6))
    check('Collective holding 6: its existing codes still answer a retry', create(b, over, owner, COLLECTIVE, codes('o-1', 'o-2', 'o-3', 'o-4', 'o-5', 'o-6'))['status'], 'replayed')
    check('the other Spaces were not touched by any of this', (held(studio), held(third)), (studio_before, 1))

print(f'{checks} checks passed')
