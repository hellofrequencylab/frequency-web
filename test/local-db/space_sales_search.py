#!/usr/bin/env python3
"""The sales archive search on real PostgreSQL 17: one read finds the oldest sale in a large archive, every
source is scoped to the one Space, a split order matches on this Space's own lines only, words match the way
the app matches them, pages neither repeat nor skip, and only the service role may call it.

Run:  PGFIX_DIR=<folder with pgfix.py> python3 test/local-db/space_sales_search.py

Every row is invented. The database is local, on a unix socket, and dropped at the end. The function comes
from the repo's own migration (20270404030000); the tables are stubs with the columns and indexes it reads."""
import os, sys, time
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
STUBS = """
create table public.profiles (id uuid primary key default gen_random_uuid(), display_name text);
create table public.commerce_products (id uuid primary key default gen_random_uuid(), owner_kind text, owner_space_id uuid);
create table public.commerce_orders (id uuid primary key default gen_random_uuid(), buyer_profile_id uuid, guest_email text,
  owner_kind text, owner_space_id uuid, funds_flow text not null default 'destination', status text not null,
  created_at timestamptz not null default now(), paid_at timestamptz);
create index commerce_orders_space_idx on public.commerce_orders (owner_space_id, created_at desc) where owner_space_id is not null;
create table public.commerce_order_items (id uuid primary key default gen_random_uuid(), order_id uuid, product_id uuid, title text);
create index commerce_order_items_order_idx on public.commerce_order_items (order_id);
create table public.commerce_order_transfers (id uuid primary key default gen_random_uuid(), order_id uuid, owner_kind text, owner_space_id uuid);
create index commerce_order_transfers_owner_space_idx on public.commerce_order_transfers (owner_space_id);
create table public.events (id uuid primary key default gen_random_uuid(), title text, space_id uuid, host_space_id uuid);
create table public.event_tickets (id uuid primary key default gen_random_uuid(), event_id uuid, buyer_profile_id uuid, guest_email text,
  status text, refunded_at timestamptz, succeeded_at timestamptz, comped_at timestamptz);
create index event_tickets_event_id_idx on public.event_tickets (event_id);
create table public.space_donations (id uuid primary key default gen_random_uuid(), space_id uuid, donor_profile_id uuid,
  status text, refunded_at timestamptz, succeeded_at timestamptz);
create index space_donations_space_idx on public.space_donations (space_id);
"""
OURS, THEIRS = '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b2'
ARCHIVE = 60_000
FN = 'public.search_space_sales(uuid, text[], text, integer, integer)'
checks = 0


def check(name, got, want):
    global checks
    assert got == want, f'{name}: got {got!r}, wanted {want!r}'
    checks += 1
    print(f'ok  {name}')


with pgfix.database() as db:
    a = db.client()
    a.q(STUBS)
    db.migration(a, 'space_sales_search', ROOT)
    db.migration(a, 'space_sales_search', ROOT)
    check('the migration applies twice', a.q("select count(*) from pg_proc where proname='search_space_sales'"), '1')
    for role, want in (('anon', 'f'), ('authenticated', 'f'), ('service_role', 't')):
        check(f'{role} may call it: {want}', a.q(f"select has_function_privilege('{role}', '{FN}', 'execute')"), want)

    def find(*words, source=None, space=OURS, limit=51, offset=0):
        arr = 'array[' + ','.join("'" + w.replace("'", "''") + "'" for w in words) + ']::text[]'
        src = 'null' if source is None else f"'{source}'"
        return a.rows(f"select kind, id from public.search_space_sales('{space}', {arr}, {src}, {limit}, {offset})")

    # A long archive for this Space, and as long a one for another, so a plan that ignores the Space shows.
    for space in (OURS, THEIRS):
        a.q(f"""with o as (insert into public.commerce_orders (owner_kind, owner_space_id, status, guest_email, created_at, paid_at)
              select 'space', '{space}', 'paid', 'guest' || n || '@example.test', now() - n * interval '1 minute', now() - n * interval '1 minute'
                from generate_series(1, {ARCHIVE}) n returning id)
            insert into public.commerce_order_items (order_id, title) select id, 'Studio class' from o""")
    a.q("insert into public.profiles (id, display_name) values ('00000000-0000-0000-0000-00000000c0de', 'José O’Neil')")

    def order(space, item, when, status='paid', buyer="'00000000-0000-0000-0000-00000000c0de'", flow='destination'):
        owner = 'null' if space is None else f"'{space}'"
        oid = a.q(f"""insert into public.commerce_orders (owner_kind, owner_space_id, funds_flow, status, buyer_profile_id, created_at, paid_at)
                      values ('space', {owner}, '{flow}', '{status}', {buyer}, {when}, {when}) returning id""")
        if item:
            a.q(f"insert into public.commerce_order_items (order_id, title) values ('{oid}', '{item}')")
        return oid

    oldest = order(OURS, 'Clay mug 100%', "now() - interval '9 years'")
    order(OURS, 'Clay mug', 'now()', status='failed')
    order(THEIRS, 'Clay mug 100%', 'now()')
    a.q('analyze')

    began = time.monotonic()
    check('finds the oldest of 60,001 sales, behind the newest', find('jose', 'mug'), [('order', oldest)])
    took = time.monotonic() - began
    print(f'    {took * 1000:.0f} ms')
    check('in under 3 s, on a busy machine', took < 3, True)
    check('by item and buyer together, apostrophe and accents aside', find("o'neil", 'clay'), [('order', oldest)])
    check('by reference, whole or shortened', (find(oldest), find('#' + oldest[:8])), ([('order', oldest)],) * 2)
    check('% and _ are only characters', (len(find('100%')), find('m_g'), find('%zzz%')), (1, [], []))
    check('no words finds nothing, never everything', find(), [])

    # A split order: ours by our line, never by the other seller's.
    ours, other = (a.q(f"insert into public.commerce_products (owner_kind, owner_space_id) values ('space', '{s}') returning id") for s in (OURS, THEIRS))
    split = order(None, None, "now() - interval '8 years'", flow='separate')
    a.q(f"insert into public.commerce_order_items (order_id, product_id, title) values ('{split}', '{ours}', 'Beeswax candle'), ('{split}', '{other}', 'Private poster')")
    a.q(f"insert into public.commerce_order_transfers (order_id, owner_kind, owner_space_id) values ('{split}', 'space', '{OURS}'), ('{split}', 'space', '{THEIRS}')")
    check('a split sale is found by our own line', find('beeswax'), [('order', split)])
    check('and never by the other seller’s', find('poster'), [])
    check('who finds it by theirs', find('poster', space=THEIRS), [('order', split)])

    # Tickets: hosted here, or owned here with no other host. Comps and unpaid ones are not sales.
    def ticket(host, space, status="'succeeded'", settled='now()', comped='null', refunded='null'):
        ev = a.q(f"insert into public.events (title, space_id, host_space_id) values ('Moon circle', {space}, {host}) returning id")
        return a.q(f"insert into public.event_tickets (event_id, guest_email, status, succeeded_at, comped_at, refunded_at) values ('{ev}', 'ann@example.test', {status}, {settled}, {comped}, {refunded}) returning id")
    o, t = f"'{OURS}'", f"'{THEIRS}'"
    good = {ticket(o, 'null'), ticket('null', o), ticket(o, t, status="'refunded'", refunded='now()')}
    ticket(t, o), ticket(o, o, comped='now()'), ticket(o, o, status="'pending'", settled='null')
    check('tickets follow the host, and leave out comps and unpaid ones', {i for _, i in find('moon', 'ann@')}, good)

    gift = a.q(f"insert into public.space_donations (space_id, donor_profile_id, status, succeeded_at) values ({o}, '00000000-0000-0000-0000-00000000c0de', 'succeeded', now()) returning id")
    a.q(f"insert into public.space_donations (space_id, status, succeeded_at) values ({t}, 'succeeded', now())")
    check('a gift is found by its donor', find('donation', 'jose'), [('donation', gift)])
    check('one source at a time', (find('jose', source='donations'), find('jose', source='tickets')), ([('donation', gift)], []))

    first, second = find('studio', limit=50), find('studio', limit=50, offset=50)
    check('pages neither repeat nor skip', (len(first), len(second), len(set(first + second))), (50, 50, 100))
    check('another Space finds none of ours', find('beeswax', space='00000000-0000-0000-0000-0000000000ff'), [])

    # An oversized ask is capped, and the time rests on the Space, not the table.
    check('a page is capped', len(find('studio', limit=100000)), 201)
    a.q("set enable_seqscan = off")
    plan = '\n'.join(r[0] for r in a.rows(f"explain select o.id from public.commerce_orders o where o.owner_space_id = '{OURS}' and o.status in ('paid','fulfilled','refunded')"))
    check('the Space index can serve the largest source', 'commerce_orders_space_idx' in plan, True)

print(f'\n{checks} checks passed')
