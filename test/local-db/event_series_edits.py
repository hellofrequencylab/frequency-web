"""Edits to a repeating event, kept for the dates not made yet, on a real, disposable PostgreSQL.

Run:  PGFIX_DIR=/path/to/path-b/bin python3 test/local-db/event_series_edits.py
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import events_fixture as fixture
from events_fixture import pgfix, ROOT

passed = 0
def check(label, got, want):
    global passed
    assert got == want, f'{label}: got {got!r}, wanted {want!r}'
    passed += 1; print('  ok ', label)

EVENT, JOURNEY = 'e0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001'
NAME = 'an_edit_to_later_dates_reaches_the_ones_not_made_yet'
def put(day, title, clock=0, journey='null'):
    return (f"insert into event_series_edits(anchor_id,from_day,content,journey_id,clock_ms) values('{EVENT}','{day}','{{\"title\":\"{title}\"}}',{journey},{clock}) "
            "on conflict (anchor_id,from_day) do update set content=excluded.content, journey_id=excluded.journey_id, clock_ms=excluded.clock_ms")

with pgfix.database() as db:
    a = db.client()
    a.q('create extension if not exists pgcrypto with schema extensions'); a.q(fixture.STUBS)
    a.q('create table public.journey_plans(id uuid primary key)'); a.q(f"insert into journey_plans values('{JOURNEY}')")
    a.q(f"insert into events(id,title,slug,starts_at) values('{EVENT}','Cowork','cowork','2027-01-07T18:00Z')")
    db.migration(a, NAME, ROOT); db.migration(a, NAME, ROOT)
    a.q('set role service_role')
    a.q(put('2027-01-21', 'One')); a.q(put('2027-01-21', 'Two', 68400000, f"'{JOURNEY}'"))
    check('the server keeps one edit per day, the newest', a.q("select count(*)||max(content->>'title') from event_series_edits"), '1Two')
    a.q(put('2027-01-28', 'Late', 86400000), '23514'); check('an hour past midnight is refused', True, True)
    a.q('reset role')
    for who in ('anon', 'authenticated'):
        a.q('begin'); a.q(f'set local role {who}'); a.q('select content from event_series_edits', '42501'); a.q('rollback')
        check(f'{who} cannot read it', True, True)
    a.q(f"delete from journey_plans where id='{JOURNEY}'")
    check('a deleted Journey leaves the edit without one', a.q('select count(*) from event_series_edits where journey_id is null'), '1')
    a.q(f"delete from events where id='{EVENT}'")
    check('a deleted series takes its edits with it', a.q('select count(*) from event_series_edits'), '0')
print(f'{passed} checks passed on real PostgreSQL')
