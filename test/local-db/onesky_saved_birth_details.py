"""OneSky saved birth details on a real, disposable PostgreSQL: owner-only access, two clients at once, removal.

Run:  PGFIX_DIR=<path-b>/bin python3 test/local-db/onesky_saved_birth_details.py
Every row is invented. The database is local, on a unix socket, and dropped at the end.

Real: the member_match_prefs table, its row level security policies and the birth_sky column, loaded from the
repo's own migration files. Stand-ins: public.profiles and public.nexus_regions are stubs, the two later column
additions are the `alter table public.member_match_prefs` statements lifted from their migrations (the rest of
those files needs tables this check does not have), the table grants copy the hosted default for signed-in
members, and the SQL below copies what the app's save and remove actions send.

A client report never reaches this table. This check proves the other half: a Space admin who prepares client
reports is an ordinary signed-in member here and cannot read or change anyone else's saved birth details.
"""
import os, re, sys, threading
from pathlib import Path

if not os.environ.get('PGFIX_DIR'):
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, os.environ['PGFIX_DIR'])
import pgfix

ROOT = Path(__file__).resolve().parents[2]
STUBS = """
create table public.profiles (id uuid primary key default gen_random_uuid(), auth_user_id uuid unique not null default gen_random_uuid());
create table public.nexus_regions (id uuid primary key default gen_random_uuid());
"""
checks = 0


def check(name, got, want):
    global checks
    assert got == want, f'{name}: got {got!r}, wanted {want!r}'
    checks += 1
    print(f'ok  {name}')


def column_additions(suffix):
    """Only the statements that add columns to member_match_prefs, from one repo migration."""
    files = [p for p in (ROOT / 'supabase/migrations').glob('*.sql') if p.stem.split('_', 1)[1] == suffix]
    assert len(files) == 1, (suffix, files)
    found = re.findall(r'alter table public\.member_match_prefs\s+add column if not exists [^;]+;', files[0].read_text())
    assert found, suffix
    return '\n'.join(found)


def sign_in(client, auth_user):
    client.q(f"reset role; set role authenticated; select set_config('request.jwt.claim.sub', '{auth_user}', false)")


SKY = '{"v":2,"precision":"date-only","instantMs":89553600000,"personality":{}}'


def save(client, profile, marker, use=True):
    """The save action: one upsert of the three stored fields and the switches."""
    return client.q(f"""
      insert into public.member_match_prefs (profile_id, birth_data, natal_chart, birth_sky, astrology_opt_in, chart_resonance_opt_in, chart_public, updated_at)
      values ('{profile}', '{{"date":"1972-11-03","marker":"{marker}","teamSharing":"private"}}', '{{"marker":"{marker}"}}',
              jsonb_set('{SKY}', '{{marker}}', '"{marker}"'), {str(use).lower()}, false, false, now())
      on conflict (profile_id) do update set birth_data = excluded.birth_data, natal_chart = excluded.natal_chart,
        birth_sky = excluded.birth_sky, astrology_opt_in = excluded.astrology_opt_in,
        chart_resonance_opt_in = excluded.chart_resonance_opt_in, chart_public = excluded.chart_public, updated_at = excluded.updated_at
      returning profile_id""")


def remove(client, profile):
    """The remove action: one update that clears the details, both charts and every switch."""
    return client.q(f"""
      update public.member_match_prefs set birth_data = null, natal_chart = null, birth_sky = null,
        astrology_opt_in = false, chart_resonance_opt_in = false, chart_public = false, updated_at = now()
      where profile_id = '{profile}' returning profile_id""")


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
    admin, a, b = db.client(), db.client(), db.client()
    admin.q(STUBS)
    for suffix in ('resonance_phase0_scaffolding', 'member_birth_sky'):
        db.migration(admin, suffix, ROOT)
        db.migration(admin, suffix, ROOT)
    for suffix in ('natal_chart_matching', 'birth_chart_resonance'):
        admin.q(column_additions(suffix))
        admin.q(column_additions(suffix))
    check('the migrations run twice without error', True, True)
    admin.q('grant usage on schema public to authenticated, anon; grant select on public.profiles to authenticated, anon;'
            'grant select, insert, update, delete on public.member_match_prefs to authenticated, anon')

    people = admin.rows('insert into public.profiles default values returning id, auth_user_id')
    people += admin.rows('insert into public.profiles default values returning id, auth_user_id')
    (member, member_auth), (host, host_auth) = people
    state = lambda p: admin.rows(f"""select birth_data->>'marker', natal_chart->>'marker', birth_sky->>'marker', astrology_opt_in
                                     from public.member_match_prefs where profile_id = '{p}'""")
    count = lambda: int(admin.q('select count(*) from public.member_match_prefs'))

    # 1. The member saves their own details. Saving again keeps one row.
    sign_in(a, member_auth)
    sign_in(b, host_auth)
    check('a member saves their own birth details', save(a, member, 'first'), member)
    check('saving again keeps one row', (save(a, member, 'second'), count()), (member, 1))
    check('the second save replaced all three stored fields together', state(member), [('second', 'second', 'second', 't')])

    # 2. A Space admin preparing client reports is just another signed-in member here.
    check('another member cannot read the saved details', b.rows(f"select birth_data from public.member_match_prefs where profile_id = '{member}'"), [])
    check('another member sees no rows at all', b.q('select count(*) from public.member_match_prefs'), '0')
    check('another member cannot remove them', remove(b, member), None)
    check('another member cannot overwrite them', b.q(f"update public.member_match_prefs set birth_data = '{{}}' where profile_id = '{member}' returning profile_id"), None)
    b.q(f"insert into public.member_match_prefs (profile_id, birth_data) values ('{member}', '{{}}')", expect='42501')
    check('another member cannot write a row in their name', state(member), [('second', 'second', 'second', 't')])
    b.q(f"""insert into public.member_match_prefs (profile_id, birth_data) values ('{member}', '{{"marker":"forged"}}')
            on conflict (profile_id) do update set birth_data = excluded.birth_data""", expect='42501')
    check('an upsert aimed at their row is refused too', state(member), [('second', 'second', 'second', 't')])
    check('nobody can delete a row, including its owner', a.q(f"delete from public.member_match_prefs where profile_id = '{member}' returning profile_id"), None)
    anon = db.client()
    anon.q('set role anon')
    check('a signed-out visitor sees nothing', anon.q('select count(*) from public.member_match_prefs'), '0')
    check('the saved details are untouched', state(member), [('second', 'second', 'second', 't')])

    # 3. Two of the member's own devices save at the same moment: one row, one writer's values throughout.
    c = db.client()
    sign_in(c, member_auth)
    first, second, waited = race((a, lambda x: save(x, member, 'phone')), (c, lambda x: save(x, member, 'laptop')))
    check('both devices are told the save worked', (first, second), (member, member))
    check('the second device waited for the first', waited, True)
    check('one row, with all three fields from the later save', (count(), state(member)), (1, [('laptop', 'laptop', 'laptop', 't')]))

    # 4. Remove on one device while another saves: the row is never half cleared.
    first, second, waited = race((a, lambda x: remove(x, member)), (c, lambda x: save(x, member, 'laptop-again')))
    check('remove then save: both report success and the save waited', (first, second, waited), (member, member, True))
    check('the later save wins whole', state(member), [('laptop-again', 'laptop-again', 'laptop-again', 't')])
    first, second, waited = race((c, lambda x: save(x, member, 'late')), (a, lambda x: remove(x, member)))
    check('save then remove: both report success and the remove waited', (first, second, waited), (member, member, True))
    check('the later remove clears the details, both charts and the switch', state(member), [(None, None, None, 'f')])

    # 5. Remove twice. The row stays as an empty shell, so a repeat still reports success.
    check('removing again is safe', (remove(a, member), state(member)), (member, [(None, None, None, 'f')]))
    check('no birth detail is left anywhere in the row', admin.q(f"""select count(*) from public.member_match_prefs
      where profile_id = '{member}' and (birth_data is not null or natal_chart is not null or birth_sky is not null or chart_public or chart_resonance_opt_in)"""), '0')

    # 6. The host's own row is theirs alone as well.
    check('the host saves their own details', save(b, host, 'host'), host)
    check('the member cannot read the host row', a.q(f"select count(*) from public.member_match_prefs where profile_id = '{host}'"), '0')

    # 7. No table exists that could hold a client's report.
    tables = [r[0] for r in admin.rows("select table_name from information_schema.tables where table_schema = 'public' order by 1")]
    check('the only birth record table is the member-owned one', [t for t in tables if re.search('birth|chart|onesky|client|match_prefs', t)], ['member_match_prefs'])

print(f'\n{checks} checks passed on real PostgreSQL.')
