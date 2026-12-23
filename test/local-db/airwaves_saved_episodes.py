"""Airwaves saved episodes on a real, disposable PostgreSQL: two devices saving at once, the limit, isolation.

Run:  PGFIX_DIR=<path-b>/bin python3 test/local-db/airwaves_saved_episodes.py
Every row is invented. The database is local, on a unix socket, and dropped at the end. The table and
function come from the repo's own proposed migration; only public.profiles is a stub.
"""
import os, sys, threading, uuid
from pathlib import Path

if not os.environ.get('PGFIX_DIR'):
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, os.environ['PGFIX_DIR'])
import pgfix

ROOT = Path(__file__).resolve().parents[2]
STUBS = "create table public.profiles (id uuid primary key default gen_random_uuid());"
checks = 0


def check(name, got, want):
    global checks
    assert got == want, f'{name}: got {got!r}, wanted {want!r}'
    checks += 1
    print(f'ok  {name}')


def save(client, profile, recording, title='Morning Drift', show='River'):
    return client.q(f"select public.airwaves_save_episode('{profile}', '{recording}', '{title}', '{show}')")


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
    db.migration(a, 'airwaves_saved_episodes', ROOT)
    db.migration(a, 'airwaves_saved_episodes', ROOT)
    check('the migration runs twice without error', True, True)

    member, other = (a.q('insert into public.profiles default values returning id') for _ in range(2))
    held = lambda p: int(a.q(f"select count(*) from public.airwaves_saved_episodes where profile_id='{p}'"))
    episode = str(uuid.uuid4())

    # 1. The same episode saved from two devices at the same moment keeps one row.
    first, second, waited = race((a, lambda c: save(c, member, episode)), (b, lambda c: save(c, member, episode)))
    check('both devices are told the episode is saved', (first, second), ('t', 't'))
    check('the second device waited for the first', waited, True)
    check('one row for one episode', held(member), 1)

    # 2. A retry keeps the first save time and never blanks the label.
    before = a.q(f"select saved_at from public.airwaves_saved_episodes where recording_id='{episode}'")
    a.q(f"select public.airwaves_save_episode('{member}', '{episode}', null, null)")
    row = a.rows(f"select saved_at, title, show_title from public.airwaves_saved_episodes where recording_id='{episode}'")
    check('a retry changes nothing', row, [(before, 'Morning Drift', 'River')])

    # 3. The limit holds when two devices save different episodes at 199.
    a.q(f"""insert into public.airwaves_saved_episodes (profile_id, recording_id)
            select '{member}', gen_random_uuid() from generate_series(1, 198)""")
    check('199 saved before the race', held(member), 199)
    x, y = str(uuid.uuid4()), str(uuid.uuid4())
    first, second, waited = race((a, lambda c: save(c, member, x)), (b, lambda c: save(c, member, y)))
    check('one device saves and the other is refused', sorted([first, second]), ['f', 't'])
    check('the refused device waited for the count', waited, True)
    check('the limit of 200 holds', held(member), 200)
    check('an episode already saved still reads as saved at the limit', save(a, member, episode), 't')

    # 4. Without the lock the same race overshoots: count in each session, then insert.
    a.q(f"delete from public.airwaves_saved_episodes where recording_id in ('{x}', '{y}')")
    seen = [int(c.q(f"select count(*) from public.airwaves_saved_episodes where profile_id='{member}'")) for c in (a, b)]
    for c in (a, b):
        c.q(f"insert into public.airwaves_saved_episodes (profile_id, recording_id) values ('{member}', gen_random_uuid())")
    check('count-then-insert from the app would have passed both and stored 201', (seen, held(member)), ([199, 199], 201))

    # 5. Another member's list is separate, and removing an account removes its rows.
    check('another member can save the same episode', save(b, other, episode), 't')
    check('lists are per profile', (held(member), held(other)), (201, 1))
    a.q(f"delete from public.profiles where id='{other}'")
    check('rows leave with the account', held(other), 0)

    # 6. A deleted episode leaves the pointer in place (no foreign key), so Listen can say so.
    check('the only foreign key is the profile, so a deleted episode leaves its pointer',
          a.rows("select confrelid::regclass::text from pg_constraint where conrelid='public.airwaves_saved_episodes'::regclass and contype='f'"), [('profiles',)])

    # 7. Signed-in and anonymous database roles reach neither the table nor the function.
    for role in ('authenticated', 'anon'):
        b.q(f'set role {role}')
        b.q('select count(*) from public.airwaves_saved_episodes', expect='42501')
        b.q(f"insert into public.airwaves_saved_episodes (profile_id, recording_id) values ('{member}', gen_random_uuid())", expect='42501')
        b.q(f"select public.airwaves_save_episode('{member}', gen_random_uuid())", expect='42501')
        b.q('reset role')
        check(f'{role} is refused on the table and the function', True, True)
    b.q('set role service_role')
    check('the service role can save', b.q(f"select public.airwaves_save_episode('{member}', '{episode}')"), 't')
    b.q('reset role')

print(f'\n{checks} checks passed on real PostgreSQL')
