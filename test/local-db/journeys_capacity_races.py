#!/usr/bin/env python3
"""Journeys on real PostgreSQL 17: the locked count-and-write for publishing and for seats
(supabase/migrations/20270402070000_journey_capacity_locked_writes.sql, a PROPOSAL).
Run: PGFIX_DIR=<path-b>/bin python3 test/local-db/journeys_capacity_races.py

Proves, with independent database clients racing for real:
  two clients for the last place · a whole batch fits or none of it is written · a failed call
  writes nothing and frees the place · the same request sent twice counts once · everything
  already published or seated survives a plan downgrade · a second Space is never affected.

What is real: the repo's own migrations for journey_plans, journey_plan_items, journey_enrollments
and journey_runs, and the proposal itself. Its advisory lock, row lock and counts decide every result.

What is FAKED: the plan. The cap is a number the caller passes (the app reads it from lib/pricing);
a "downgrade" here is the same call made with a smaller number. journey_plans.space_id is added by
hand below because its migration (20260711020000_object_space_id.sql) alters five other tables too.

What is SIMULATED: two browsers are two database clients released together by a barrier. One
failure is INJECTED with a trigger, and is labelled where it happens."""
import os, sys, threading, time
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
AUTHOR, AUTHOR2 = uid(1), uid(2)                      # Sample Author, a second invented author
STUDIO, SECOND, ROOT_SPACE = uid(11), uid(12), uid(13)  # Sample Studio, a second Space, the platform root
person = lambda n: uid(1000 + n)                      # invented members

passed = 0
def ok(name, cond, got=None):
    global passed
    if not cond: raise AssertionError(f'{name}: {got}')
    passed += 1; print('ok ', name)

STUBS = """
create table public.profiles (id uuid primary key, auth_user_id uuid unique, display_name text);
create table public.practices (id uuid primary key default gen_random_uuid());
create table public.domains (id uuid primary key default gen_random_uuid());
create table public.circles (id uuid primary key default gen_random_uuid());
create table public.events (id uuid primary key default gen_random_uuid());
create table public.spaces (id uuid primary key, type text not null default 'business', name text);
create function public.get_my_profile_id() returns uuid language sql stable security definer as
  $f$ select id from public.profiles where auth_user_id = auth.uid() $f$;
create function public.get_my_role() returns text language sql stable as $f$ select 'member'::text $f$;
"""
SCHEMA = ['journey_plans', 'journey_plan_adoptions', 'journey_lesson_blocks', 'journeys_v2', 'journey_settings_attributes']
AFTER = """alter table public.journey_plans add column if not exists space_id uuid references public.spaces(id) on delete cascade;
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
alter role service_role bypassrls;"""

def race(clients, sqls):
    """Run one statement per client at the same moment; return each result or its SQLSTATE."""
    out = [None] * len(clients); gate = threading.Barrier(len(clients))
    def run(i):
        gate.wait()
        try: out[i] = clients[i].q(sqls[i])
        except AssertionError as e: out[i] = 'err ' + str(e)[:5]
    ts = [threading.Thread(target=run, args=(i,)) for i in range(len(clients))]
    [t.start() for t in ts]; [t.join() for t in ts]
    return out

n_plans = 0
def new_plan(svc, author=AUTHOR, space=None, live=False, seat_cap=None):
    """One Journey with a phase and a lesson, so 'content is preserved' has content to count."""
    global n_plans; n_plans += 1
    p = uid(5000 + n_plans)
    svc.q(f"""insert into public.journey_plans(id, slug, title, author_id, space_id, visibility, enroll_cap)
      values ('{p}', 'journey-{n_plans}', 'Journey {n_plans}', '{author}', {f"'{space}'" if space else 'null'}, '{'unlisted' if live else 'private'}', {seat_cap if seat_cap else 'null'})""")
    svc.q(f"""with ph as (insert into public.journey_plan_items(plan_id, block_type, title, sort_order) values ('{p}','phase','Week 1',0) returning id)
      insert into public.journey_plan_items(plan_id, parent_id, block_type, title, sort_order, body) select '{p}', id, 'lesson', 'Open the door', 0, 'Words of the lesson.' from ph""")
    return p

sql_n = lambda v: 'null' if v is None else (str(v) if isinstance(v, int) else f"'{v}'")
publish = lambda plan, cap, space=None, vis='unlisted': f"select public.journey_publish_within_cap('{plan}','{vis}',{sql_n(cap)},{sql_n(space)})->>'status'"
def seats(plan, people, cap=None, scope=None, run=None, field='status'):
    arr = 'array[' + ','.join(f"'{p}'" for p in people) + ']::uuid[]'
    return f"select public.journey_seats_take_within_cap('{plan}',{arr},{sql_n(cap)},{sql_n(scope)},{sql_n(run)})->>'{field}'"
LIVE = "select count(*) from public.journey_plans where visibility in ('unlisted','public') and %s"
ROWS = "select count(*) from public.journey_enrollments where plan_id = '%s'"

with pgfix.database() as db:
    svc, a, b, c = db.client(), db.client(), db.client(), db.client()
    svc.q(STUBS)
    for name in SCHEMA: db.migration(svc, name, ROOT)
    svc.q(AFTER)
    name = db.migration(svc, 'journey_capacity_locked_writes', ROOT)
    db.migration(svc, 'journey_capacity_locked_writes', ROOT)
    ok(f'{name} loads, and loads a second time without error', True)
    svc.q(f"insert into public.profiles(id, display_name) values ('{AUTHOR}','Sample Author'), ('{AUTHOR2}','Second Author')")
    svc.q(f"insert into public.profiles(id, display_name) select ('00000000-0000-4000-8000-' || lpad((1000+g)::text, 12, '0'))::uuid, 'Local Member ' || g from generate_series(1, 80) g")
    svc.q(f"insert into public.spaces(id, type, name) values ('{STUDIO}','business','Sample Studio'), ('{SECOND}','business','Second Space'), ('{ROOT_SPACE}','root','Frequency')")
    for cl in (svc, a, b, c): cl.q('reset role; set role service_role')

    # ── WHO MAY CALL ───────────────────────────────────────────────────────────────────────────────
    draft = new_plan(svc)
    c.q('reset role; set role authenticated')
    c.q(publish(draft, 1), expect='42501')
    c.q(seats(draft, [person(1)]), expect='42501')
    c.q('reset role; set role anon')
    c.q(publish(draft, 1), expect='42501')
    c.q('reset role; set role service_role')
    ok('a signed-in member and a visitor cannot call either function; only the server can', True)
    svc.q(publish(draft, 1, vis='private'), expect='22023')
    svc.q(seats(draft, [], 1, 'journey'), expect='22023')
    svc.q(seats(draft, [person(1)], 5, 'everyone'), expect='22023')
    ok('a publish to "private", an empty roster and an unknown people scope are refused as bad requests', True)
    ok('an unknown Journey writes nothing', svc.q(publish(uid(999), 1)) == 'not_found' and svc.q(seats(uid(999), [person(1)])) == 'not_found')

    # ══ PUBLISH ════════════════════════════════════════════════════════════════════════════════════
    # ── Two clients for the last place: one author, allotment of 1, two drafts ─────────────────────
    d1, d2 = draft, new_plan(svc)
    got = race([a, b], [publish(d1, 1), publish(d2, 1)])
    ok('two tabs publishing two drafts into one free place: one is published, one is told the allotment is full', sorted(got) == ['over_cap', 'published'], got)
    ok('and the author has one live Journey, not two', svc.q(LIVE % f"author_id='{AUTHOR}'") == '1')
    won = d1 if svc.q(f"select visibility from public.journey_plans where id='{d1}'") == 'unlisted' else d2
    lost = d2 if won == d1 else d1
    ok('the refused draft is still a private draft', svc.q(f"select visibility from public.journey_plans where id='{lost}'") == 'private')
    ok('the refusal reports how many are live', svc.q(f"select public.journey_publish_within_cap('{lost}','unlisted',1,null)->>'used'") == '1')

    # ── The same request sent twice ────────────────────────────────────────────────────────────────
    stamp = svc.q(f"select updated_at from public.journey_plans where id='{won}'")
    ok('the winner sent again answers "already published"', svc.q(publish(won, 1)) == 'already_published')
    ok('and writes nothing the second time', svc.q(f"select updated_at from public.journey_plans where id='{won}'") == stamp)
    solo = new_plan(svc, author=AUTHOR2)
    got = race([a, b], [publish(solo, 1)] * 2)
    ok('one publish delivered twice at the same moment: once published, once already published, never refused', sorted(got) == ['already_published', 'published'], got)
    ok('a live Journey moves into the library without being counted again, even at the allotment', svc.q(publish(won, 1, vis='public')) == 'already_published' and svc.q(f"select visibility from public.journey_plans where id='{won}'") == 'public')
    ok('with no cap (a paid plan, or the grace window) a second Journey publishes', svc.q(publish(lost, None)) == 'published')

    # ── A Space's allotment, and a second Space beside it ──────────────────────────────────────────
    for _ in range(2): new_plan(svc, space=STUDIO, live=True)
    s1, s2, other = new_plan(svc, space=STUDIO), new_plan(svc, space=STUDIO), new_plan(svc, space=SECOND)
    got = race([a, b, c], [publish(s1, 3, STUDIO), publish(s2, 3, STUDIO), publish(other, 1, SECOND)])
    ok('Sample Studio on 2 of 3: two editors publish at once, one gets the last place', sorted(got[:2]) == ['over_cap', 'published'], got)
    ok('and the second Space publishes its own first Journey in the same moment', got[2] == 'published', got)
    ok('Sample Studio holds exactly 3 live Journeys', svc.q(LIVE % f"space_id='{STUDIO}'") == '3')
    ok("the Space's allotment does not count the same author's personal Journeys", svc.q(LIVE % f"author_id='{AUTHOR}'") == '6')
    ok('a Journey that has left the Space the caller named is not published into it', svc.q(publish(s1 if got[0] == 'over_cap' else s2, 3, SECOND)) == 'scope_changed')

    # ── The lock is real: a second publisher waits for the first, and a ROLLBACK frees the place ──
    held, waiting = new_plan(svc, space=SECOND), new_plan(svc, space=SECOND)
    a.q('begin'); ok('first publisher (not yet committed) takes the last place of 2', a.q(publish(held, 2, SECOND)) == 'published')
    result = {}
    t = threading.Thread(target=lambda: result.setdefault('b', b.q(publish(waiting, 2, SECOND)))); t.start()
    time.sleep(0.6)
    ok('the second publisher is made to wait, it does not read a stale count', 'b' not in result and t.is_alive())
    a.q('rollback'); t.join()
    ok('the first request fails and rolls back: its place is free and the waiting publisher gets it', result['b'] == 'published', result)
    ok('the rolled-back draft is still a draft', svc.q(f"select visibility from public.journey_plans where id='{held}'") == 'private')
    ok('the second Space holds exactly 2', svc.q(LIVE % f"space_id='{SECOND}'") == '2')

    # ── INJECTED failure inside the write: nothing is written and the next request is not blocked ─
    svc.q('reset role')
    svc.q(f"""create function public.test_fail_publish() returns trigger language plpgsql as $f$ begin
      if new.id = '{held}' and new.visibility <> 'private' then raise exception 'injected failure' using errcode = 'XX001'; end if; return new; end $f$;
      create trigger test_fail_publish before update on public.journey_plans for each row execute function public.test_fail_publish();""")
    svc.q('set role service_role')
    svc.q(publish(held, 3, SECOND), expect='XX001')
    ok('a write that fails part-way leaves the draft private', svc.q(f"select visibility from public.journey_plans where id='{held}'") == 'private')
    svc.q('reset role; drop trigger test_fail_publish on public.journey_plans; set role service_role')
    ok('and the same request, retried, publishes into the place it never used', svc.q(publish(held, 3, SECOND)) == 'published')

    # ── Downgrade: everything already published stays, with its content ────────────────────────────
    lessons = "select count(*) from public.journey_plan_items i join public.journey_plans p on p.id = i.plan_id where p.space_id = '%s'"
    before_live, before_content = svc.q(LIVE % f"space_id='{STUDIO}'"), svc.q(lessons % STUDIO)
    spare = s1 if svc.q(f"select visibility from public.journey_plans where id='{s1}'") == 'private' else s2
    ok('Sample Studio drops to a plan of 1 with 3 live: a new publish is refused', svc.q(publish(spare, 1, STUDIO)) == 'over_cap')
    ok('the refusal reports the 3 that are live', svc.q(f"select public.journey_publish_within_cap('{spare}','unlisted',1,'{STUDIO}')->>'used'") == '3')
    ok('every Journey it had published is still live', svc.q(LIVE % f"space_id='{STUDIO}'") == before_live == '3')
    ok('and every phase and lesson is still there', svc.q(lessons % STUDIO) == before_content)
    live_one = svc.q(f"select id from public.journey_plans where space_id='{STUDIO}' and visibility='unlisted' limit 1")
    ok('a live Journey can still be listed while the Space is over its number', svc.q(publish(live_one, 1, STUDIO, 'public')) == 'already_published')

    # ══ SEATS ══════════════════════════════════════════════════════════════════════════════════════
    # ── Two clients for the last seat (the author's own seat count) ────────────────────────────────
    room = new_plan(svc, live=True, seat_cap=2)
    ok('the first person takes a seat', svc.q(seats(room, [person(1)])) == 'seated')
    got = race([a, b], [seats(room, [person(2)]), seats(room, [person(3)])])
    ok('two people for the last seat of 2: one is seated, one is told the Journey is full', sorted(got) == ['full', 'seated'], got)
    ok('and the Journey holds 2, not 3', svc.q(ROWS % room) == '2')

    # ── The same request twice ─────────────────────────────────────────────────────────────────────
    ok('a seated person asking again is answered "replayed", never "full"', svc.q(seats(room, [person(1)])) == 'replayed')
    ok('and still holds one seat', svc.q(ROWS % room + f" and profile_id='{person(1)}'") == '1')
    open_room = new_plan(svc, live=True, seat_cap=3)
    got = race([a, b], [seats(open_room, [person(4)])] * 2)
    ok('one enrolment delivered twice at the same moment leaves one seat', sorted(got) == ['replayed', 'seated'] and svc.q(ROWS % open_room) == '1', got)

    # ── A whole batch fits, or none of it is written ───────────────────────────────────────────────
    hall = new_plan(svc, live=True, seat_cap=5)
    svc.q(seats(hall, [person(n) for n in (10, 11, 12)]))
    svc.q("insert into public.circles default values")
    circle = svc.q("select id from public.circles limit 1")
    mk_run = lambda plan: svc.q(f"insert into public.journey_runs(plan_id, circle_id, host_id) values ('{plan}', '{circle}', '{AUTHOR}') returning id")
    run1 = mk_run(hall)
    ok('a Circle of 3 into 2 free seats is refused whole', svc.q(seats(hall, [person(n) for n in (13, 14, 15)], run=run1)) == 'full')
    ok('and not one of the three was seated', svc.q(ROWS % hall) == '3')
    ok('a Circle of 4 where 2 are already in needs only 2 seats, and is seated', svc.q(seats(hall, [person(n) for n in (10, 11, 13, 14)], run=run1)) == 'seated')
    ok('all four hold a seat in the Run, and the Journey has 5 people', svc.q(f"select count(*) from public.journey_enrollments where run_id='{run1}'") == '4' and svc.q(f"select count(distinct profile_id) from public.journey_enrollments where plan_id='{hall}'") == '5')
    ok('the Run request sent again writes nothing', svc.q(seats(hall, [person(n) for n in (10, 11, 13, 14)], run=run1)) == 'replayed')
    wrong_run = mk_run(room)
    svc.q(seats(hall, [person(20)], run=wrong_run), expect='22023')
    ok("a Run of another Journey cannot be used to seat people in this one", True)

    arena = new_plan(svc, live=True, seat_cap=6)
    svc.q(seats(arena, [person(21), person(22)]))
    r1, r2 = mk_run(arena), mk_run(arena)
    got = race([a, b], [seats(arena, [person(n) for n in (23, 24, 25)], run=r1), seats(arena, [person(n) for n in (26, 27, 28)], run=r2)])
    ok('two Circles of 3 racing for 4 free seats: one Circle is seated whole, the other is refused whole', sorted(got) == ['full', 'seated'], got)
    ok('the Journey holds 5 (never 8, never a split roster)', svc.q(ROWS % arena) == '5')
    ok('the refused Run has nobody in it', '0' in (svc.q(f"select count(*) from public.journey_enrollments where run_id='{r1}'"), svc.q(f"select count(*) from public.journey_enrollments where run_id='{r2}'")))

    # ── A failed batch rolls back whole ────────────────────────────────────────────────────────────
    before = svc.q(ROWS % open_room)
    svc.q(seats(open_room, [person(30), uid(424242)]), expect='23503')
    ok('a roster naming someone who does not exist fails, and the real person beside them is not seated', svc.q(ROWS % open_room) == before)
    ok('the same roster without the bad name is then seated', svc.q(seats(open_room, [person(30)])) == 'seated')

    # ── The plan's people allowance, per Journey (a Space's Journey) ───────────────────────────────
    studio_j = new_plan(svc, space=STUDIO, live=True)
    svc.q(seats(studio_j, [person(n) for n in range(40, 64)], 25, 'journey'))
    ok('24 people are seated on a plan that allows 25', svc.q(ROWS % studio_j) == '24')
    second_j = new_plan(svc, space=SECOND, live=True)
    got = race([a, b, c], [seats(studio_j, [person(64)], 25, 'journey'), seats(studio_j, [person(65)], 25, 'journey'), seats(second_j, [person(66)], 25, 'journey')])
    ok('two people for place 25: one seated, one told the plan is full', sorted(got[:2]) == ['people_full', 'seated'], got)
    ok("and the second Space's Journey seats its own person in the same moment", got[2] == 'seated', got)
    ok('the Journey holds 25', svc.q(ROWS % studio_j) == '25')
    ok('a finished seat does not hold a place: after one person completes, one more is seated',
       svc.q(f"update public.journey_enrollments set completed_at = now() where plan_id='{studio_j}' and profile_id='{person(40)}' returning 1") == '1' and svc.q(seats(studio_j, [person(67)], 25, 'journey')) == 'seated')

    # ── Downgrade: everyone seated stays ───────────────────────────────────────────────────────────
    ok('the Space drops to a plan of 10 with 25 active: a new person is refused', svc.q(seats(studio_j, [person(68)], 10, 'journey')) == 'people_full')
    ok('the refusal reports the 25 active', svc.q(seats(studio_j, [person(68)], 10, 'journey', field='used')) == '25')
    ok('every person already seated keeps their seat', svc.q(ROWS % studio_j) == '26')
    ok('and a seated person asking again is not refused', svc.q(seats(studio_j, [person(50)], 10, 'journey')) == 'replayed')

    # ── The author's allowance, across every Journey they authored ─────────────────────────────────
    j1, j2 = new_plan(svc, author=AUTHOR2, live=True), new_plan(svc, author=AUTHOR2, space=ROOT_SPACE, live=True)
    svc.q(seats(j1, [person(n) for n in range(1, 6)], 10, 'author')); svc.q(seats(j2, [person(n) for n in range(6, 10)], 10, 'author'))
    got = race([a, b], [seats(j1, [person(70)], 10, 'author'), seats(j2, [person(71)], 10, 'author')])
    ok("an author on 9 of 10 people: two people join two DIFFERENT Journeys of theirs at once, one is seated", sorted(got) == ['people_full', 'seated'], got)
    ok('the author has 10 active people across both (a Journey stamped to the platform root counts as personal)',
       svc.q(f"select count(*) from public.journey_enrollments e join public.journey_plans p on p.id=e.plan_id where p.author_id='{AUTHOR2}' and e.completed_at is null") == '10')
    held_before = svc.q(ROWS % j1)
    ok('a batch of 2 into the author allowance with 0 left is refused whole', svc.q(seats(j1, [person(72), person(73)], 10, 'author')) == 'people_full' and svc.q(ROWS % j1) == held_before)

print(f'\n{passed} checks passed on real PostgreSQL')
