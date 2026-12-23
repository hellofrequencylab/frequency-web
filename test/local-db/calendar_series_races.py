"""Two people changing one repeating calendar entry at once, on a real, disposable PostgreSQL.

split_calendar_series is the repo's own (20270404160000, then 20270404170000). The table is a stand-in with no row security:
who may write is proven in supabase/tests/split_calendar_series.test.sql, not here.

Run:  PGFIX_DIR=/path/to/path-b/bin python3 test/local-db/calendar_series_races.py
"""
import os, sys, threading
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, os.environ.get('PGFIX_DIR', ''))
try:
    import pgfix
except ImportError:
    sys.exit('PGFIX_DIR must name the folder holding pgfix.py (the disposable Postgres helper).')

SPACE, SERIES, ME = (f'{k}0000000-0000-4000-8000-000000000001' for k in 'cdb')
ROUNDS = 25
passed = 0
def check(label, ok):
    global passed
    assert ok, label
    passed += 1; print('  ok ', label)

SCHEMA = f"""
create schema if not exists private;
create or replace function private.get_my_profile_id() returns uuid language sql as $$ select '{ME}'::uuid $$;
create table space_calendar_entries(
  id uuid primary key default gen_random_uuid(), space_id uuid, kind text, title text check (title <> ''), notes text, location text,
  all_day boolean, starts_at timestamptz, ends_at timestamptz, time_zone text, status text, blocks_time boolean, visibility text,
  stage text, description text, hold_expires_at timestamptz, plan_id uuid, recurrence_rule text, exception_dates date[] default '{{}}',
  option_group uuid, published_event_id uuid, removed_at timestamptz, removed_by uuid, source_kind text, source_id uuid, metadata jsonb,
  created_by uuid, updated_at timestamptz default clock_timestamp());
create function touch() returns trigger language plpgsql as $$ begin new.updated_at := clock_timestamp(); return new; end $$;
create trigger touch before update on space_calendar_entries for each row execute function touch();
"""

def fresh(a):
    a.q('delete from space_calendar_entries')
    a.q(f"insert into space_calendar_entries(id,space_id,kind,title,all_day,starts_at,ends_at,time_zone,status,recurrence_rule) "
        f"values('{SERIES}','{SPACE}','pencil','Craft Night',false,'2026-10-05T19:30Z','2026-10-05T21:30Z','America/Los_Angeles','scheduled','FREQ=WEEKLY')")
    return a.q(f"select updated_at from space_calendar_entries where id='{SERIES}'")

def split(rev, day, title): return f"select split_calendar_series('{SPACE}','{SERIES}','{day}','{{\"title\":\"{title}\"}}'::jsonb,'{rev}'::timestamptz)"

def race(clients, sqls):
    out = [None] * len(sqls); gate = threading.Barrier(len(sqls))
    def run(i):
        try: gate.wait(); out[i] = ('ok', clients[i].q(sqls[i]))
        except BaseException as e: out[i] = ('refused', str(e))
    ts = [threading.Thread(target=run, args=(i,)) for i in range(len(sqls))]
    for t in ts: t.start()
    for t in ts: t.join()
    for how, what in out: assert how == 'ok' or 'FQ409' in what or 'stale revision' in what, what
    return [o[0] for o in out], out

def copies(a): return int(a.q(f"select count(*) from space_calendar_entries where id <> '{SERIES}'"))
def skips(a): return a.q(f"select cardinality(exception_dates) from space_calendar_entries where id='{SERIES}'")

with pgfix.database() as db:
    a = db.client(); a.q(SCHEMA)
    db.migration(a, 'calendar_split_revision', ROOT)
    db.migration(a, 'calendar_split_needs_a_revision', ROOT)
    cs = [db.client() for _ in range(4)]
    for _ in range(ROUNDS):
        rev = fresh(a); how, out = race(cs, [split(rev, '2026-10-12', 'Guest')] * 4)
        assert sorted(how) == ['ok'] + ['refused'] * 3 and copies(a) == 1 and skips(a) == '1', out
    check('one date moved from four tabs makes one copy and one skip', True)
    for _ in range(ROUNDS):
        rev = fresh(a); how, out = race(cs, [split(rev, '2026-10-12', 'One'), split(rev, '2026-10-19', 'Two')])
        assert sorted(how) == ['ok', 'refused'] and copies(a) == 1 and skips(a) == '1', out
    check('two people changing different dates: the second is told to refresh, nothing is half saved', True)
    for _ in range(ROUNDS):
        rev = fresh(a)
        edit = f"update space_calendar_entries set title='Renamed' where id='{SERIES}' and updated_at='{rev}' returning title"
        how, out = race(cs, [split(rev, '2026-10-12', 'Guest'), edit])
        split_won, edit_won = how[0] == 'ok', out[1][1] == 'Renamed'
        assert split_won != edit_won and copies(a) == int(split_won), out
    check('a whole-series edit racing a one-date edit: exactly one lands', True)
    rev = fresh(a)
    how, out = race(cs, [split(rev, '2026-10-12', 'Guest')]); how, out = race(cs, [split(rev, '2026-10-12', 'Guest')])
    check('sending the same change again after a lost reply makes no second copy', how == ['refused'] and copies(a) == 1)
print(f'{passed} checks passed')
