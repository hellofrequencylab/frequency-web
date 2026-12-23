"""Airwaves paid playback on a real, disposable PostgreSQL: who the purchase decision says yes to.

Run:  PGFIX_DIR=<path-b>/bin python3 test/local-db/airwaves_private_playback.py

This runs PATH A's migration `airwaves_private_playback` (20270404160200), which holds the function
`airwaves_listener_grant` that lib/airwaves/entitlement.ts asks on every playback request. The
migration is read from supabase/migrations when it is there (after the joint merge), otherwise from
the local branch `local/operations-joint` with `git show`. Nothing is written to that branch. If it
is in neither place the script stops and says so; it never passes without running the function.

Every row is invented. The database is local, on a unix socket, and dropped at the end. The tables
below are stubs with only the columns the function reads; storage.buckets and storage.objects stand
in for Supabase storage, so what is proven is the database rule, not the storage service itself.
"""
import os, subprocess, sys
from pathlib import Path

if not os.environ.get('PGFIX_DIR'):
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, os.environ['PGFIX_DIR'])
import pgfix

ROOT = Path(__file__).resolve().parents[2]
NAME = '20270404160200_airwaves_private_playback.sql'
on_disk = ROOT / 'supabase' / 'migrations' / NAME
if on_disk.exists():
    # Both steps: the access rules, then the switch that closes the public file links.
    MIGRATION, SOURCE = on_disk.read_text() + (on_disk.parent / '20270404170100_recordings_media_is_private.sql').read_text(), 'supabase/migrations'
else:
    shown = subprocess.run(['git', '-C', str(ROOT), 'show', f'local/operations-joint:supabase/migrations/{NAME}'], capture_output=True, text=True)
    if shown.returncode != 0:
        sys.exit(f'{NAME} is not in supabase/migrations and not on local/operations-joint. Nothing was tested.')
    MIGRATION, SOURCE = shown.stdout, 'local/operations-joint (git show, read only)'

STUBS = """
create schema if not exists storage;
create table storage.buckets (id text primary key, public boolean not null default false);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text);
alter table storage.objects enable row level security;
-- The read rule the bucket had while it was public, and one for another bucket.
create policy old_public_read on storage.objects for select to anon, authenticated using (bucket_id in ('recordings-media', 'covers'));
grant usage on schema storage to anon, authenticated, service_role;
grant select on storage.objects, storage.buckets to anon, authenticated, service_role;
insert into storage.buckets (id, public) values ('recordings-media', true), ('covers', true);

create table public.profiles (id uuid primary key default gen_random_uuid());
create table public.spaces (id uuid primary key default gen_random_uuid(), status text not null default 'active');
create table public.library_assets (id uuid primary key default gen_random_uuid(), space_id uuid, storage_bucket text, storage_path text, status text not null default 'approved');
create table public.recordings (id uuid primary key default gen_random_uuid(), space_id uuid, loom_asset_id uuid, title text, price jsonb, required_entitlement text);
create table public.commerce_products (id uuid primary key default gen_random_uuid(), owner_kind text, owner_space_id uuid, product_kind text, title text, price_cents int);
create table public.commerce_orders (id uuid primary key default gen_random_uuid(), buyer_profile_id uuid, buyer_email text, owner_kind text, owner_space_id uuid,
  status text, refunded_at timestamptz, amount_cents int, created_at timestamptz not null default now());
create table public.commerce_order_items (id uuid primary key default gen_random_uuid(), order_id uuid, product_id uuid, subtotal_cents int, qty int);
create table public.space_membership_tiers (id uuid primary key default gen_random_uuid(), space_id uuid);
create table public.space_memberships (id uuid primary key default gen_random_uuid(), space_id uuid, member_profile_id uuid, tier_id uuid, status text, payment_status text);
grant usage on schema public to anon, authenticated, service_role;
"""
checks = 0


def check(name, got, want):
    global checks
    assert got == want, f'{name}: got {got!r}, wanted {want!r}'
    checks += 1
    print(f'ok  {name}')


with pgfix.database() as db:
    a, b = db.client(), db.client()
    a.q(STUBS)
    a.q(MIGRATION)
    a.q(MIGRATION)
    check(f'the migration runs twice without error (from {SOURCE})', True, True)

    new = lambda table, cols='', vals='': a.q(f"insert into public.{table} {('(' + cols + ') values (' + vals + ')') if cols else 'default values'} returning id")
    buyer, other, partial_buyer = new('profiles'), new('profiles'), new('profiles')
    studio, second = new('spaces'), new('spaces')
    a.q("insert into storage.objects (bucket_id, name) values ('recordings-media', 'sample/drift.mp3'), ('covers', 'sample/cover.png')")

    def recording(space, path, price, key=None):
        asset = new('library_assets', 'space_id, storage_bucket, storage_path', f"'{space}', 'recordings-media', '{path}'")
        return new('recordings', 'space_id, loom_asset_id, title, price, required_entitlement',
                   f"'{space}', '{asset}', 'Supporter Session', '{price}', {repr(key) if key else 'null'}")

    def product(space, kind='digital'):
        return new('commerce_products', 'owner_kind, owner_space_id, product_kind, title, price_cents', f"'space', '{space}', '{kind}', 'Supporter Session', 500")

    def order(who, space, item, status='paid', cents=500, created='now()', refunded='null'):
        oid = new('commerce_orders', 'buyer_profile_id, buyer_email, owner_kind, owner_space_id, status, amount_cents, created_at, refunded_at',
                  f"'{who}', 'listener@example.test', 'space', '{space}', '{status}', {cents}, {created}, {refunded}")
        new('commerce_order_items', 'order_id, product_id, subtotal_cents, qty', f"'{oid}', '{item}', {cents}, 1")
        return oid

    def grant(client, rec, space, who):
        who_sql = f"'{who}'" if who else 'null'
        return client.q(f"select public.airwaves_listener_grant('{rec}', '{space}', {who_sql})")

    FIXED = '{"mode":"fixed","amountCents":500}'
    paid = recording(studio, 'sample/drift.mp3', FIXED)
    item = product(studio)
    a.q(f"insert into public.airwaves_access_rules (recording_id, product_id, valid_from) values ('{paid}', '{item}', now() - interval '1 hour')")
    a.q('set role service_role')

    # 1. Nothing is granted by a price or a title alone.
    check('no order: no access', grant(a, paid, studio, buyer), None)
    a.q('reset role')
    first_order = order(buyer, studio, item)
    a.q('set role service_role')
    answer = grant(a, paid, studio, buyer)
    check('a paid order for the bound product opens it, and names the private file', '"allowed": true' in answer and '"privatePath": "sample/drift.mp3"' in answer, True)
    check('with no end date', '"expiresAt": null' in answer, True)
    check('someone else gets nothing from that order', grant(a, paid, studio, other), None)
    check('the same question asked for another Space gets nothing', grant(a, paid, second, buyer), None)
    check('a missing listener gets nothing', grant(a, paid, studio, None), None)
    a.q('reset role')

    # 2. A fresh check: a refund from a second connection closes the very next question.
    b.q(f"update public.commerce_orders set refunded_at = now() where id = '{first_order}'")
    check('the order still reads paid after a partial refund', a.q(f"select status from public.commerce_orders where id='{first_order}'"), 'paid')
    a.q('set role service_role')
    check('a PARTIAL refund (stamped, status still paid) closes it on the next question', grant(a, paid, studio, buyer), None)
    a.q('reset role')
    b.q(f"update public.commerce_orders set refunded_at = null, status = 'refunded' where id = '{first_order}'")
    a.q('set role service_role')
    check('a full refund closes it', grant(a, paid, studio, buyer), None)
    a.q('reset role')
    for status in ('pending', 'cancelled', 'failed'):
        b.q(f"update public.commerce_orders set status = '{status}' where id = '{first_order}'")
        check(f'a {status} order gives nothing', grant(a, paid, studio, buyer), None)
    b.q(f"update public.commerce_orders set status = 'fulfilled' where id = '{first_order}'")
    check('a fulfilled order opens it again', grant(a, paid, studio, buyer) is not None, True)

    # 3. Nothing inferred: the same email, title and price on an order for a different product.
    twin = product(studio)
    order(partial_buyer, studio, twin)
    check('an order for another product with the same title, price and email gives nothing', grant(a, paid, studio, partial_buyer), None)
    order(other, second, item)
    check("an order placed with another Space gives nothing", grant(a, paid, studio, other), None)
    a.q(f"update public.commerce_orders set amount_cents = 0 where buyer_profile_id = '{other}'")
    check('a zero-amount order gives nothing', grant(a, paid, studio, other), None)

    # 4. The rule's own window.
    a.q(f"update public.airwaves_access_rules set valid_from = now() + interval '1 hour' where recording_id = '{paid}'")
    check('a rule that has not started gives nothing', grant(a, paid, studio, buyer), None)
    a.q(f"update public.airwaves_access_rules set valid_from = now() - interval '1 minute' where recording_id = '{paid}'")
    a.q(f"update public.commerce_orders set created_at = now() - interval '1 day' where id = '{first_order}'")
    check('a purchase made before the product was bound is not backdated', grant(a, paid, studio, buyer), None)
    a.q(f"update public.commerce_orders set created_at = now() where id = '{first_order}'")
    a.q(f"update public.airwaves_access_rules set valid_from = now() - interval '2 hours', expires_at = now() - interval '1 second' where recording_id = '{paid}'")
    check('an elapsed grant gives nothing', grant(a, paid, studio, buyer), None)
    a.q(f"update public.airwaves_access_rules set expires_at = now() + interval '20 seconds' where recording_id = '{paid}'")
    cutoff = a.q(f"select (public.airwaves_listener_grant('{paid}', '{studio}', '{buyer}')->>'expiresAt')::timestamptz between now() + interval '15 seconds' and now() + interval '20 seconds'")
    check('a grant with a cutoff reports the cutoff, so the link can end with it', cutoff, 't')
    a.q(f"update public.airwaves_access_rules set expires_at = null where recording_id = '{paid}'")
    a.q(f"delete from public.airwaves_access_rules where recording_id = '{paid}'")
    check('a recording with no product or tier bound to it gives nothing, even to its buyer', grant(a, paid, studio, buyer), None)
    a.q(f"insert into public.airwaves_access_rules (recording_id, product_id, valid_from) values ('{paid}', '{item}', now() - interval '1 hour')")
    check('binding it again opens it', grant(a, paid, studio, buyer) is not None, True)

    # 5. The Space and the file.
    a.q(f"update public.spaces set status = 'suspended' where id = '{studio}'")
    check('a suspended Space gives nothing', grant(a, paid, studio, buyer), None)
    a.q(f"update public.spaces set status = 'active' where id = '{studio}'")
    a.q("update storage.buckets set public = true where id = 'recordings-media'")
    check('if the bucket were public again, nothing is granted', grant(a, paid, studio, buyer), None)
    a.q("update storage.buckets set public = false where id = 'recordings-media'")
    shared = recording(studio, 'sample/drift.mp3', '{"mode":"free"}')
    check('a file that a second recording also uses is not granted', grant(a, paid, studio, buyer), None)
    a.q(f"delete from public.recordings where id = '{shared}'")
    check('alone on its file again, it opens', grant(a, paid, studio, buyer) is not None, True)

    # 6. A tier key: a current, paid seat on the bound tier. A key and a price need both.
    tier = new('space_membership_tiers', 'space_id', f"'{studio}'")
    keyed = recording(studio, 'sample/keyed.mp3', '{"mode":"free"}', 'supporters')
    a.q(f"insert into public.airwaves_access_rules (recording_id, tier_id, entitlement_key, valid_from) values ('{keyed}', '{tier}', 'supporters', now() - interval '1 hour')")
    check('no seat on the tier: nothing', grant(a, keyed, studio, buyer), None)
    seat = new('space_memberships', 'space_id, member_profile_id, tier_id, status, payment_status', f"'{studio}', '{buyer}', '{tier}', 'active', 'active'")
    check('an active, paid seat on the bound tier opens it', grant(a, keyed, studio, buyer) is not None, True)
    for column, value in (('payment_status', 'past_due'), ('payment_status', 'canceled'), ('status', 'cancelled')):
        a.q(f"update public.space_memberships set {column} = '{value}' where id = '{seat}'")
        check(f'a seat with {column} {value} gives nothing', grant(a, keyed, studio, buyer), None)
        a.q(f"update public.space_memberships set status = 'active', payment_status = 'active' where id = '{seat}'")
    a.q(f"update public.recordings set required_entitlement = 'patrons' where id = '{keyed}'")
    check('a rule whose key no longer matches the recording gives nothing', grant(a, keyed, studio, buyer), None)

    both = recording(studio, 'sample/both.mp3', FIXED, 'supporters')
    a.q(f"insert into public.airwaves_access_rules (recording_id, product_id, tier_id, entitlement_key, valid_from) values ('{both}', '{item}', '{tier}', 'supporters', now() - interval '1 hour')")
    check('a key and a price: the seat and the order together open it', grant(a, both, studio, buyer) is not None, True)
    a.q(f"update public.space_memberships set payment_status = 'past_due' where id = '{seat}'")
    check('a key and a price: the order without the seat gives nothing', grant(a, both, studio, buyer), None)
    a.q(f"update public.space_memberships set payment_status = 'active' where id = '{seat}'")
    a.q(f"update public.commerce_orders set refunded_at = now() where id = '{first_order}'")
    check('a key and a price: the seat without an unrefunded order gives nothing', grant(a, both, studio, buyer), None)
    a.q(f"update public.commerce_orders set refunded_at = null where id = '{first_order}'")

    # 7. Who may ask, and who may read the bindings.
    for role in ('anon', 'authenticated'):
        b.q(f'set role {role}')
        b.q(f"select public.airwaves_listener_grant('{paid}', '{studio}', '{buyer}')", expect='42501')
        b.q('select count(*) from public.airwaves_access_rules', expect='42501')
        check(f'{role} cannot ask the function or read the bindings', True, True)
        # 8. The old public address: the bucket is private and a session cannot read its files.
        check(f'{role} sees no file in recordings-media', b.q("select count(*) from storage.objects where bucket_id = 'recordings-media'"), '0')
        check(f'{role} still sees files in another bucket', b.q("select count(*) from storage.objects where bucket_id = 'covers'"), '1')
        b.q('reset role')
    check('the bucket is not public', a.q("select public from storage.buckets where id = 'recordings-media'"), 'f')

print(f'\n{checks} checks passed on real PostgreSQL')
