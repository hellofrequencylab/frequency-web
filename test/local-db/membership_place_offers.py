"""A website guest who paid claims their membership while on the Space's waitlist, on a real, disposable PostgreSQL.
No network, no Stripe, no shared database. The guest table, the one-open-row rule and the claim are the repo's own SQL.

Run:  PGFIX_DIR=<folder with pgfix.py> python3 test/local-db/membership_place_offers.py
"""
import os, re, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, os.environ.get('PGFIX_DIR', ''))
try:
    import pgfix
except ImportError:
    sys.exit('PGFIX_DIR must name the folder holding pgfix.py (the disposable Postgres helper).')
def src(v): return next((ROOT / 'supabase/migrations').glob(v + '*.sql')).read_text()
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
SPACE, MIA, GOLD, SILVER = (uid(i) for i in range(1, 5))
passed = 0
def check(label, got, want):
    global passed
    assert got == want, f'{label}: got {got!r}, wanted {want!r}'
    passed += 1; print('  ok ', label)

with pgfix.database() as db:
    a = db.client()
    a.q(f"""create table spaces(id uuid primary key); create table space_membership_tiers(id uuid primary key);
      create table profiles(id uuid primary key, auth_user_id uuid, created_at timestamptz default now());
      create schema if not exists auth;
      create table if not exists auth.users(id uuid primary key, email text, email_confirmed_at timestamptz);
      create or replace function auth.uid() returns uuid language sql as $$ select '{MIA}'::uuid $$;
      create table space_memberships(id uuid primary key default gen_random_uuid(), space_id uuid not null, member_profile_id uuid not null,
        tier_id uuid not null, status text not null default 'active', payment_status text, stripe_subscription_id text, billing_interval text not null default 'month',
        started_at timestamptz not null default now(), created_at timestamptz not null default now());""")
    index = re.search(r'create unique index if not exists space_memberships_one_open_per_member.*?;', src('20261221000000'), re.S).group(0)
    a.q(index)
    a.q(src('20270350010000'))
    mig = src('20270404060100')
    a.q(mig); a.q(mig)
    check('the migration runs twice', a.q("select count(*) from information_schema.columns where table_name='space_memberships' and column_name='place_offered_at'"), '1')
    a.q(f"""insert into spaces values('{SPACE}'); insert into space_membership_tiers values('{GOLD}'),('{SILVER}');
      insert into auth.users values('{MIA}','mia@example.org',now()); insert into profiles(id,auth_user_id) values('{MIA}','{MIA}');
      insert into space_memberships(space_id,member_profile_id,tier_id,status) values('{SPACE}','{MIA}','{GOLD}','waitlist');
      insert into space_guest_memberships(space_id,tier_id,guest_email,stripe_subscription_id,status,payment_status,billing_interval)
        values('{SPACE}','{SILVER}','mia@example.org','sub_1','active','active','month')""")
    rows = lambda: a.q("select string_agg(status||':'||coalesce(stripe_subscription_id,'-'), ',' order by status) from space_memberships")
    check('the claim gives them the membership they paid for', a.q('select count(*) from claim_guest_memberships()'), '1')
    check('their waitlist spot is closed', rows(), 'active:sub_1,cancelled:-')
    check('a second sign-in changes nothing', a.q('select count(*) from claim_guest_memberships()'), '0')
    check('and leaves one open row', rows(), 'active:sub_1,cancelled:-')
    check('signed-out callers cannot run it', a.q("select has_function_privilege('anon','claim_guest_memberships()','execute')::text"), 'false')
print(f'{passed} checks passed')
