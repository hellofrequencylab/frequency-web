"""A member's old handle, on a real, disposable PostgreSQL: who it belongs to after a rename or a deletion.

The triggers and handle_is_available are the repo's own (20270403030100). profiles is a stand-in.

Run:  PGFIX_DIR=/path/to/path-b/bin python3 test/local-db/profile_handle_history.py
"""
import os, sys, threading
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, os.environ.get('PGFIX_DIR', ''))
try:
    import pgfix
except ImportError:
    sys.exit('PGFIX_DIR must name the folder holding pgfix.py (the disposable Postgres helper).')

A, B, C = (f'{k}0000000-0000-4000-8000-000000000001' for k in 'abc')
ROUNDS = 25
passed = 0
def check(label, ok):
    global passed
    assert ok, label
    passed += 1; print('  ok ', label)

SCHEMA = """
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create table profiles(id uuid primary key, auth_user_id uuid, handle text unique);
"""
def refused(fn):
    try: fn(); return False
    except Exception as e: return 'reserved' in str(e).lower() or 'duplicate' in str(e).lower()

def fresh(a):
    a.q('delete from profiles'); a.q('delete from profile_handle_history')
    a.q(f"insert into profiles values('{A}','{A}','sample'),('{B}','{B}','second')")
rename = lambda who, to: f"update profiles set handle='{to}' where id='{who}' returning handle"

with pgfix.database() as db:
    a = db.client(); a.q(SCHEMA); db.migration(a, 'profile_handle_history', ROOT)
    fresh(a); a.q(rename(A, 'renamed'))
    check('a second member cannot rename to a handle the first gave up', refused(lambda: a.q(rename(B, 'sample'))))
    check('nor can a new account', refused(lambda: a.q(f"insert into profiles values('{C}','{C}','sample') returning id")))
    check('the free-handle check says no to everyone else', a.q("select handle_is_available('sample')") in ('f', 'false', False))
    a.q(f"select set_config('test.uid','{A}',false)")
    check('and yes to the member it is held for', a.q("select handle_is_available('sample')") in ('t', 'true', True))
    a.q("select set_config('test.uid','',false)")
    check('who can take it back', a.q(rename(A, 'sample')) == 'sample' and a.q("select count(*) from profile_handle_history where old_handle='sample'") == '0')
    a.q(rename(A, 'renamed')); a.q("update profile_handle_history set reserved_until = now() - interval '1 second'")
    check('once the year is over it is free', a.q(rename(B, 'sample')) == 'sample')
    fresh(a); a.q(rename(A, 'renamed')); a.q(f"delete from profiles where id='{A}'")
    check("a deleted account's handles, old and current, are held and point at nobody",
          a.q("select string_agg(old_handle, ',' order by old_handle) from profile_handle_history where profile_id is null") == 'renamed,sample'
          and refused(lambda: a.q(rename(B, 'renamed'))) and refused(lambda: a.q(rename(B, 'sample'))))
    cs = [db.client() for _ in range(2)]
    for _ in range(ROUNDS):
        fresh(a); gate = threading.Barrier(2); out = [None, None]
        def run(i, sql):
            gate.wait()
            try: out[i] = cs[i].q(sql)
            except Exception as e: out[i] = e
        ts = [threading.Thread(target=run, args=x) for x in enumerate([rename(A, 'renamed'), rename(B, 'sample')])]
        for t in ts: t.start()
        for t in ts: t.join()
        assert out[0] == 'renamed' and isinstance(out[1], Exception), out
        assert a.q(f"select handle from profiles where id='{B}'") == 'second', out
    check('giving a handle up and taking it at the same moment never hands it over', True)
print(f'{passed} checks passed')
