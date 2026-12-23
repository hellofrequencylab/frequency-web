"""Mindmap Studio on a real, disposable PostgreSQL: who can reach the private bucket, and who wins a race.

Run:  PGFIX_DIR=<path-b>/bin python3 test/local-db/mindmap_storage.py

Mindmap Studio keeps each revision as one object in the private `library-files` bucket and relies on
two database facts: (1) no storage policy lets a signed-in or anonymous caller touch that bucket, so
only the server (service role) reaches it, and (2) an object name can exist once, so of two saves of
the same revision exactly one is written.

WHAT IS REAL: PostgreSQL 17, row level security, the unique index, independent sessions racing, and
the repo's own migration that creates the bucket. Every storage policy the repo's migrations declare
is loaded too where its dependencies allow.
WHAT IS A STAND-IN: `storage.buckets` and `storage.objects` belong to the hosted platform and are not
in this repo, so they are declared here with the platform's shape (row level security on, unique
bucket + name, table rights for the three API roles). The upload/remove steps mirror what the
server code in lib/mindmap-studio/private-maps.ts asks the bucket to do; the TypeScript itself is
covered by lib/mindmap-studio/private-maps.test.ts. Every row is invented.
"""
import os, re, sys, threading
from pathlib import Path

if not os.environ.get('PGFIX_DIR'):
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, os.environ['PGFIX_DIR'])
import pgfix

ROOT = Path(__file__).resolve().parents[2]
OWNER, OTHER = '11111111-eeee-4542-8800-000000000001', '22222222-aaaa-4791-babe-111111111112'
STUBS = """
create schema if not exists storage;
create table storage.buckets (id text primary key, name text not null, public boolean default false,
  file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id),
  name text not null, owner uuid, metadata jsonb, created_at timestamptz default now());
create unique index bucketid_objname on storage.objects (bucket_id, name);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as
  $f$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $f$;
create function storage.filename(name text) returns text language sql immutable as
  $f$ select (string_to_array(name, '/'))[array_length(string_to_array(name, '/'), 1)] $f$;
grant usage on schema storage, public to anon, authenticated, service_role;
grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
alter role service_role bypassrls;
create table public.library_assets (id uuid primary key default gen_random_uuid(), kind text not null default 'document');
"""
checks = 0


def check(name, got, want):
    global checks
    assert got == want, f'{name}: got {got!r}, wanted {want!r}'
    checks += 1
    print(f'ok  {name}')


def path(user, name):
    return f'mindmap-studio/{user}/{name}'


def act_as(c, role, user=None):
    c.q(f"reset role; select set_config('request.jwt.claim.sub', '{user or ''}', false); "
        f"select set_config('request.jwt.claim.role', '{role}', false); set role {role}")


def put(c, name, expect=None):
    """The server's upload with upsert off: a plain insert that the unique name either accepts or refuses."""
    return c.q(f"insert into storage.objects (bucket_id, name) values ('library-files', '{name}') returning name", expect=expect)


def names(c, user):
    return [r[0].rsplit('/', 1)[1] for r in c.rows(
        f"select name from storage.objects where bucket_id = 'library-files' and name like '{path(user, '')}%' order by name")]


def race(db, name, clients=2):
    """Start every insert inside its own open transaction, then let them all commit."""
    cs = [db.client() for _ in range(clients)]
    for c in cs:
        act_as(c, 'service_role')
    out, gate = [None] * clients, threading.Barrier(clients)

    def go(i):
        gate.wait()
        try:
            cs[i].q(f"begin; insert into storage.objects (bucket_id, name) values ('library-files', '{name}'); "
                    "select pg_sleep(0.05); commit")
            out[i] = 'saved'
        except AssertionError as e:
            cs[i].q('rollback')
            out[i] = str(e)[:5]
    ts = [threading.Thread(target=go, args=(i,)) for i in range(clients)]
    [t.start() for t in ts]
    [t.join() for t in ts]
    return sorted(out)


with pgfix.database() as db:
    admin = db.client()
    admin.q(STUBS)
    check('repo migration creates the bucket', db.migration(admin, 'library_files_bucket', ROOT), '20270346001700_library_files_bucket.sql')
    check('the bucket is private', admin.q("select public from storage.buckets where id = 'library-files'"), 'f')

    # Every storage policy in the repo, so a policy written for another bucket cannot open this one unnoticed.
    found = loaded = 0
    for file in sorted((ROOT / 'supabase/migrations').glob('*.sql')):
        sql = re.sub(r'--[^\n]*', '', file.read_text())
        for policy in re.findall(r'create\s+policy\b[^;]*?\bon\s+storage\.objects\b[^;]*;', sql, flags=re.I | re.S):
            found += 1
            # A restrictive policy can only narrow what the permissive ones allow, so it never opens this
            # bucket. It is still loaded below, and the reads after it prove the bucket stays closed.
            narrows = re.search(r'\bas\s+restrictive\b', policy, flags=re.I)
            buckets = set(re.findall(r"bucket_id\s*=\s*'([^']+)'", policy))
            assert narrows or (buckets and 'library-files' not in buckets), f'{file.name}: a storage policy is not limited to another bucket:\n{policy}'
            name = re.search(r'create\s+policy\s+("[^"]+"|\S+)', policy, flags=re.I).group(1)
            try:
                admin.q(f'drop policy if exists {name} on storage.objects; ' + policy)
                loaded += 1
            except AssertionError:
                pass  # needs a table or function outside this fixture; its text was still checked above
    check('every storage policy in the repo names a bucket other than library-files', found > 0, True)
    print(f'    {found} storage policies read, {loaded} also loaded into this database')
    check('no loaded policy mentions the bucket', admin.q(
        "select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' "
        "and (coalesce(qual, '') || coalesce(with_check, '')) like '%library-files%'"), '0')

    # The server writes one member's map and a view link.
    server = db.client()
    act_as(server, 'service_role')
    for name in ('1-1.txt', '1-2.txt', 'share-1.txt'):
        put(server, path(OWNER, name))
    check('the server sees the owner folder', names(server, OWNER), ['1-1.txt', '1-2.txt', 'share-1.txt'])

    # Direct calls with a member's own session, bypassing the app: the owner, another member, and nobody.
    for who, role, user in (('another member', 'authenticated', OTHER), ('the owner, direct', 'authenticated', OWNER), ('anonymous', 'anon', None)):
        c = db.client()
        act_as(c, role, user)
        check(f'{who}: cannot list or read', c.q("select count(*) from storage.objects"), '0')
        put(c, path(OWNER, '1-3.txt'), expect='42501')
        put(c, path(user or OTHER, '1-1.txt'), expect='42501')
        check(f'{who}: cannot overwrite', c.q(
            f"with hit as (update storage.objects set name = name || '.x' where name like '{path(OWNER, '')}%' returning 1) select count(*) from hit"), '0')
        check(f'{who}: cannot delete', c.q(
            "with hit as (delete from storage.objects returning 1) select count(*) from hit"), '0')
        check(f'{who}: cannot move any object into the bucket', c.q(
            "with hit as (update storage.objects set bucket_id = 'library-files' returning 1) select count(*) from hit"), '0')
    check('nothing changed after the direct calls', names(server, OWNER), ['1-1.txt', '1-2.txt', 'share-1.txt'])

    # Two tabs save revision 3 from revision 2 at the same moment.
    for round_ in range(5):
        admin.q(f"delete from storage.objects where name = '{path(OWNER, '1-3.txt')}'")
        check(f'race {round_ + 1}: one of two saves of the same revision is written', race(db, path(OWNER, '1-3.txt')), ['23505', 'saved'])
    check('one copy of the contested revision', admin.q(f"select count(*) from storage.objects where name = '{path(OWNER, '1-3.txt')}'"), '1')
    check('three tabs: still one', (admin.q(f"delete from storage.objects where name = '{path(OWNER, '1-3.txt')}'"),
                                    race(db, path(OWNER, '1-3.txt'), 3))[1], ['23505', '23505', 'saved'])

    # Two tabs create a view link for the same map: one link file, so one working secret.
    admin.q(f"delete from storage.objects where name = '{path(OWNER, 'share-1.txt')}'")
    check('one of two view links is written', race(db, path(OWNER, 'share-1.txt')), ['23505', 'saved'])

    # A view link is two objects: the owner's link file and a lookup object named by the token's digest,
    # outside every owner folder. The lookup name carries no account id, and no member session can see it.
    LOOKUP = 'mindmap-studio-links/' + 'ab' * 32 + '.txt'
    put(server, LOOKUP)
    check('the lookup name holds no account id', OWNER in LOOKUP or OTHER in LOOKUP, False)
    for who, role, user in (('another member', 'authenticated', OTHER), ('the owner, direct', 'authenticated', OWNER), ('anonymous', 'anon', None)):
        c = db.client()
        act_as(c, role, user)
        check(f'{who}: cannot see or find a lookup object', c.q(
            "select count(*) from storage.objects where name like 'mindmap-studio-links/%'"), '0')
        put(c, 'mindmap-studio-links/' + 'cd' * 32 + '.txt', expect='42501')
        check(f'{who}: cannot delete a lookup object', c.q(
            f"with hit as (delete from storage.objects where name = '{LOOKUP}' returning 1) select count(*) from hit"), '0')
    check('the lookup object is still there for the server', server.q(
        f"select count(*) from storage.objects where name = '{LOOKUP}'"), '1')

    # Replacing a link from two tabs: each removes the old link file, then both try to write the new one.
    for round_ in range(3):
        admin.q(f"delete from storage.objects where name = '{path(OWNER, 'share-1.txt')}'")
        put(server, path(OWNER, 'share-1.txt'))
        a, b = db.client(), db.client()
        act_as(a, 'service_role'); act_as(b, 'service_role')
        gone = sorted(c.q(f"with hit as (delete from storage.objects where name = '{path(OWNER, 'share-1.txt')}' returning 1) select count(*) from hit") for c in (a, b))
        check(f'replace {round_ + 1}: only one tab removed the old link', gone, ['0', '1'])
        check(f'replace {round_ + 1}: one new link file is written', race(db, path(OWNER, 'share-1.txt')), ['23505', 'saved'])
    # Turning a link off is the removal of the owner's link file. Once it is gone a lookup object
    # left behind points at nothing, and the same name can never hold a second lookup.
    server.q(f"delete from storage.objects where name = '{path(OWNER, 'share-1.txt')}'")
    check('revoked: no link file, lookup alone remains', (names(server, OWNER).count('share-1.txt'), server.q(
        "select count(*) from storage.objects where name like 'mindmap-studio-links/%'")), (0, '1'))
    put(server, LOOKUP, expect='23505')

    # 12 maps: both clients see 11 maps and each tries to take the last place. Then both try a 13th.
    admin.q('delete from storage.objects')
    for slot in range(1, 12):
        put(server, path(OWNER, f'{slot}-1.txt'))

    def free_slot(c, cap=12):
        # As privateMaps does: count the maps held, refuse at the allowance, else take the lowest free place of 24.
        used = {int(n.split('-')[0]) for n in names(c, OWNER) if n[0].isdigit()}
        return None if len(used) >= cap else next((s for s in range(1, 25) if s not in used), None)
    a, b = db.client(), db.client()
    act_as(a, 'service_role'); act_as(b, 'service_role')
    seen = [free_slot(a), free_slot(b)]
    check('both clients pick the twelfth place', seen, [12, 12])
    put(a, path(OWNER, '12-1.txt'))
    put(b, path(OWNER, '12-1.txt'), expect='23505')
    check('twelve maps, and no free place for a thirteenth', (len(names(server, OWNER)), free_slot(a), free_slot(b)), (12, None, None))

    # 8 revisions: both clients hold revision 8, one writes 9 and trims the oldest, the other is refused.
    admin.q('delete from storage.objects')
    for rev in range(1, 9):
        put(server, path(OWNER, f'1-{rev}.txt'))
    check('race at the revision limit', race(db, path(OWNER, '1-9.txt')), ['23505', 'saved'])
    server.q(f"delete from storage.objects where name = '{path(OWNER, '1-1.txt')}'")
    check('eight revisions kept', names(server, OWNER), [f'1-{r}.txt' for r in range(2, 10)])

    # The larger allowance Path A reserved (`mindmap_expanded`: 24 maps, 16 revisions). It is not sold or
    # switched on; the decision is faked here by passing the larger numbers. Same races, at 24/25 and 16/17.
    admin.q('delete from storage.objects')
    for slot in range(1, 24):
        put(server, path(OWNER, f'{slot}-1.txt'))
    check('expanded: both clients pick the twenty-fourth place', [free_slot(a, 24), free_slot(b, 24)], [24, 24])
    check('expanded: one of three takes the twenty-fourth place', race(db, path(OWNER, '24-1.txt'), 3), ['23505', '23505', 'saved'])
    check('expanded: twenty-four maps, and no free place for a twenty-fifth', (len(names(server, OWNER)), free_slot(a, 24), free_slot(b, 24)), (24, None, None))
    # The allowance ends: the 24 maps stay, and with the base numbers there is no place for a new one
    # until the account is back under twelve.
    check('allowance ended: maps kept, no new place', (len(names(server, OWNER)), free_slot(a), free_slot(b)), (24, None, None))
    server.q(f"delete from storage.objects where name like '{path(OWNER, '')}%' and name !~ '/(1[3-9]|2[0-3])-1.txt$'")
    check('allowance ended: eleven maps left in places 13 to 23, one place opens', (len(names(server, OWNER)), free_slot(a), free_slot(b)), (11, 1, 1))
    put(a, path(OWNER, '1-1.txt'))
    put(b, path(OWNER, '1-1.txt'), expect='23505')
    check('allowance ended: twelve maps and no thirteenth', (len(names(server, OWNER)), free_slot(a), free_slot(b)), (12, None, None))
    admin.q('delete from storage.objects')
    for rev in range(1, 17):
        put(server, path(OWNER, f'1-{rev}.txt'))
    check('expanded: race at the revision limit', race(db, path(OWNER, '1-17.txt')), ['23505', 'saved'])
    server.q(f"delete from storage.objects where name = '{path(OWNER, '1-1.txt')}'")
    check('expanded: sixteen revisions kept', sorted(names(server, OWNER), key=lambda n: int(n[2:-4])), [f'1-{r}.txt' for r in range(2, 18)])

    # Account erasure. Each live link has an index entry in the owner's folder named after its lookup
    # object. The cleanup (eraseMapLinks in lib/mindmap-studio/link-index.ts) reads the leaving member's
    # folder only and removes the lookup objects it names in one statement. Nothing is found by searching
    # the lookup folder, and another member's link is untouched.
    admin.q('delete from storage.objects')
    mine, theirs = ['a1' * 32, 'b2' * 32], 'c3' * 32
    for who, digests in ((OWNER, mine), (OTHER, [theirs])):
        put(server, path(who, '1-1.txt'))
        for n, digest in enumerate(digests, 1):
            put(server, path(who, f'share-{n}.txt'))
            put(server, path(who, f'link-{digest}.txt'))
            put(server, f'mindmap-studio-links/{digest}.txt')
    put(server, path(OWNER, f'link-{mine[0]}.txt'), expect='23505')
    for who, role, user in (('another member', 'authenticated', OTHER), ('the owner, direct', 'authenticated', OWNER), ('anonymous', 'anon', None)):
        c = db.client()
        act_as(c, role, user)
        check(f'{who}: cannot see an index entry', c.q("select count(*) from storage.objects where name like '%/link-%'"), '0')
    erase = (f"with gone as (delete from storage.objects where bucket_id = 'library-files' and name in ("
             f"select 'mindmap-studio-links/' || substr(storage.filename(name), 6) from storage.objects "
             f"where bucket_id = 'library-files' and name like '{path(OWNER, 'link-')}%') returning 1) select count(*) from gone")
    check('erasure cleanup removes both of the leaving member\'s lookup objects', server.q(erase), '2')
    check('the other member\'s lookup object is the only one left', server.rows(
        "select name from storage.objects where name like 'mindmap-studio-links/%'"), [(f'mindmap-studio-links/{theirs}.txt',)])
    check('repeating the cleanup removes nothing more', server.q(erase), '0')
    server.q(f"delete from storage.objects where name like '{path(OWNER, '')}%'")
    check('after the folder is gone there is no index to read', (server.q(erase), names(server, OWNER), len(names(server, OTHER))), ('0', [], 3))

    # A map shared with a Space's team. The marker in the owner's folder names the Space and the map, so
    # the Space's lookup object is found from the folder alone. Nobody reads either object directly: a
    # teammate's view goes through the server, which checks the seat (lib/mindmap-studio/private-maps.ts).
    admin.q('delete from storage.objects')
    space, a_map, b_map = 'aaaaaaaa-1111-4111-8111-111111111111', 'c' * 8 + '-1111-4111-8111-' + 'c' * 12, 'd' * 8 + '-1111-4111-8111-' + 'd' * 12
    for who, the_map in ((OWNER, a_map), (OTHER, b_map)):
        put(server, path(who, '1-1.txt'))
        put(server, path(who, f'team-1-{space}-{the_map}.txt'))
        put(server, f'mindmap-studio-spaces/{space}/{the_map}.txt')
    put(server, f'mindmap-studio-spaces/{space}/{a_map}.txt', expect='23505')
    for who, role, user in (('a teammate', 'authenticated', OTHER), ('the owner, direct', 'authenticated', OWNER), ('anonymous', 'anon', None)):
        c = db.client()
        act_as(c, role, user)
        check(f'{who}: cannot see a Space share', c.q("select count(*) from storage.objects where name like '%/team-%' or name like 'mindmap-studio-spaces/%'"), '0')
    unlist = (f"with gone as (delete from storage.objects where bucket_id = 'library-files' and name in ("
              f"select 'mindmap-studio-spaces/' || substr(storage.filename(name), 8, 36) || '/' || substr(storage.filename(name), 45) "
              f"from storage.objects where bucket_id = 'library-files' and name like '{path(OWNER, 'team-')}%') returning 1) select count(*) from gone")
    check('erasure cleanup removes the leaving member\'s Space listing', server.q(unlist), '1')
    check('the other member\'s Space listing stays', server.rows(
        "select name from storage.objects where name like 'mindmap-studio-spaces/%'"), [(f'mindmap-studio-spaces/{space}/{b_map}.txt',)])

    admin.q('delete from storage.objects')
    put(server, path(OWNER, '1-9.txt'))

    # Another member's folder is separate even with the same file name.
    put(server, path(OTHER, '1-9.txt'))
    check('same name, other member, no clash', names(server, OTHER), ['1-9.txt'])

print(f'\n{checks} checks passed on PostgreSQL (disposable, local).')
