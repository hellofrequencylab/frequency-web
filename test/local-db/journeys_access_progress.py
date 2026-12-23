#!/usr/bin/env python3
"""Journeys on real PostgreSQL 17: publish a draft, enrol a second account, complete a lesson from two
clients, resume on another device, end the access, restore it. Progress must survive all of it.
Run: PGFIX_DIR=<path-b>/bin python3 test/local-db/journeys_access_progress.py

What is real here: the repo's own migration files for journey_plans, journey_plan_items,
journey_plan_adoptions, journey_lesson_progress, journey_enrollments, reward_grants, and Path A's
grant_paid_commerce_journey / revoke_refunded_commerce_journeys functions, loaded over minimal stub
tables. Their constraints, unique indexes, row policies and row locks decide every result below.

What is FAKED: the purchase. Path A owns orders and entitlements, so a "paid" and later "refunded"
order is a hand-written row in a stub commerce_orders table, and the access decision is taken at the
existing boundary (the two functions above). No payment, webhook or checkout code runs.

What is SIMULATED: two browsers and a second device are independent database clients. Statements
marked "mirror" repeat the SQL shape the app's service-role queries send (lib/journey-plans.ts,
lib/journeys/runs.ts, lib/journeys/grants.ts, lib/journeys/progress.ts). The app's own door and
resume rules are covered by the vitest files beside the code, not here."""
import os, sys, threading
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
AUTHOR, MEMBER, OTHER = uid(1), uid(2), uid(3)          # Sample author, Local Member, a third invented member
AUTH = {AUTHOR: uid(101), MEMBER: uid(102), OTHER: uid(103)}  # their sign-in ids
PLAN, WEEK1, WEEK2, L1, L2, L3 = uid(20), uid(21), uid(22), uid(31), uid(32), uid(33)
PRODUCT, ORDER1, ORDER2, ORDER3 = uid(40), uid(41), uid(42), uid(43)
FIRST_DAY, THREE_WEEKS_ON = '2026-01-05 09:00:00+00', '2026-01-26 09:00:00+00'  # the controlled clock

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
create function public.get_my_profile_id() returns uuid language sql stable security definer as
  $f$ select id from public.profiles where auth_user_id = auth.uid() $f$;
create function public.get_my_role() returns text language sql stable as $f$ select 'member'::text $f$;
-- Path A's tables, reduced to the columns the two journey functions read.
create table public.commerce_orders (id uuid primary key, status text not null, buyer_profile_id uuid);
create table public.commerce_products (id uuid primary key, product_kind text not null, status text not null default 'active');
create table public.commerce_order_items (order_id uuid references public.commerce_orders(id), product_id uuid references public.commerce_products(id));
"""
SCHEMA = ['journey_plans', 'journey_plan_adoptions', 'journey_lesson_blocks', 'journeys_v2', 'reward_grants', 'journey_product']
# Supabase grants table privileges to both roles, lets row policies decide for the signed-in role, and
# lets the server's service role pass them. Repeat that here (the role attribute is already the
# cluster's state; setting it again changes nothing).
GRANTS = """grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
alter role service_role bypassrls;"""

def journey_access_functions():
    """Path A's paid-Journey grant and refund functions, cut verbatim from their migration (the rest of
    that file is checkout settlement, which needs the whole commerce schema)."""
    sql = next(Path(ROOT, 'supabase/migrations').glob('*_commerce_fulfillment_continuity.sql')).read_text()
    start = sql.index('alter table public.journey_plan_adoptions add column if not exists order_id')
    last = 'grant execute on function public.revoke_refunded_commerce_journeys(uuid) to service_role;'
    return sql[start:sql.index(last) + len(last)]

def race(clients, sqls):
    """Run one statement per client at the same moment; return each result or its SQLSTATE."""
    out = [None] * len(clients); gate = threading.Barrier(len(clients))
    def run(i):
        gate.wait()
        try: out[i] = ('ok', clients[i].q(sqls[i]))
        except AssertionError as e: out[i] = ('err', str(e)[:5])
    ts = [threading.Thread(target=run, args=(i,)) for i in range(len(clients))]
    [t.start() for t in ts]; [t.join() for t in ts]
    return out

def as_server(c):
    """The app's server: the service role, which the paid-Journey functions and triggers require."""
    c.q('reset role; set role service_role')

def as_member(c, profile):
    """Put a client in a signed-in member's shoes: row policies now decide what it sees."""
    c.q(f"reset role; select set_config('request.jwt.claim.sub', '{AUTH[profile]}', false); set role authenticated")

# mirror: completeLesson (lib/journey-plans.ts), a PostgREST upsert on (profile_id, item_id)
def complete(profile, item):
    return (f"insert into public.journey_lesson_progress(profile_id, plan_id, item_id) values ('{profile}','{PLAN}','{item}') "
            "on conflict (profile_id, item_id) do update set plan_id = excluded.plan_id returning 1")
# mirror: the next lesson (lib/journeys/tree.ts currentLessonId): first lesson in reading order not yet done
NEXT = (f"select i.id from public.journey_plan_items i join public.journey_plan_items ph on ph.id = i.parent_id "
        f"where i.plan_id = '{PLAN}' and i.block_type = 'lesson' and not exists (select 1 from public.journey_lesson_progress p "
        f"where p.item_id = i.id and p.profile_id = '%s') order by ph.sort_order, i.sort_order limit 1")
# mirror: isPlanAdopted (lib/journey-plans.ts), the fact the lesson door reads
ACCESS = f"select active from public.journey_plan_adoptions where plan_id = '{PLAN}' and profile_id = '%s'"
SEATS = f"select count(*) from public.journey_enrollments where plan_id = '{PLAN}' and profile_id = '%s'"
DONE = f"select count(*) from public.journey_lesson_progress where plan_id = '{PLAN}' and profile_id = '%s'"

with pgfix.database() as db:
    svc, tab_a, tab_b, phone = db.client(), db.client(), db.client(), db.client()
    svc.q(STUBS)
    for name in SCHEMA: db.migration(svc, name, ROOT)
    svc.q(journey_access_functions())
    svc.q(GRANTS)
    for p, name in ((AUTHOR, 'Sample Author'), (MEMBER, 'Local Member'), (OTHER, 'Sample Visitor')):
        svc.q(f"insert into public.profiles values ('{p}', '{AUTH[p]}', '{name}')")

    # ── A draft: the author builds it; nobody else can read it ─────────────────────────────────────
    svc.q(f"insert into public.journey_plans(id, slug, title, author_id) values ('{PLAN}', 'first-light', 'First Light', '{AUTHOR}')")
    svc.q(f"""insert into public.journey_plan_items(id, plan_id, parent_id, block_type, title, sort_order, body) values
      ('{WEEK1}','{PLAN}',null,'phase','Week 1',0,null), ('{WEEK2}','{PLAN}',null,'phase','Week 2',1,null),
      ('{L1}','{PLAN}','{WEEK1}','lesson','Open the door',0,'Words of lesson one.'),
      ('{L2}','{PLAN}','{WEEK1}','lesson','Walk through',1,'Words of lesson two.'),
      ('{L3}','{PLAN}','{WEEK2}','lesson','Keep going',0,'Words of lesson three.')""")
    ok('a new Journey is a private draft', svc.q(f"select visibility from public.journey_plans where id='{PLAN}'") == 'private')
    as_server(svc)
    as_member(tab_a, MEMBER)
    ok('row policy: a second account cannot read the draft', tab_a.q("select count(*) from public.journey_plans") == '0')
    ok('row policy: a second account cannot read a draft lesson by its id', tab_a.q(f"select count(*) from public.journey_plan_items where id='{L1}'") == '0')
    as_member(phone, AUTHOR)
    ok('row policy: the author reads their own draft and its lessons', phone.q("select count(*) from public.journey_plan_items") == '5')
    tab_a.q(f"update public.journey_plans set visibility='public' where id='{PLAN}'")
    ok('row policy: a second account cannot publish it', svc.q(f"select visibility from public.journey_plans where id='{PLAN}'") == 'private')

    # ── Publish (the author's action, written by the service role behind the app's own check) ──────
    svc.q(f"update public.journey_plans set visibility='public', published_at=now() where id='{PLAN}'")
    ok('row policy: once published, the second account reads the lessons', tab_a.q("select count(*) from public.journey_plan_items") == '5')
    svc.q("update public.journey_plans set visibility='bogus'", expect='23514')

    # ── Enrol the second account. FAKED purchase, real access boundary. ────────────────────────────
    as_server(tab_a); as_server(tab_b); as_server(phone)
    svc.q(f"insert into public.commerce_products(id, product_kind, journey_plan_id) values ('{PRODUCT}', 'journey', '{PLAN}')")
    svc.q(f"insert into public.commerce_orders values ('{ORDER1}', 'pending', '{MEMBER}')")
    svc.q(f"insert into public.commerce_order_items values ('{ORDER1}', '{PRODUCT}')")
    grant = lambda order, who=MEMBER: f"select public.grant_paid_commerce_journey('{order}','{PLAN}','{who}')->>'state'"
    ok('an unpaid order grants nothing', svc.q(grant(ORDER1)) == 'refused')
    ok('no access before the order is paid', svc.q(ACCESS % MEMBER) is None)
    svc.q(f"update public.commerce_orders set status='paid' where id='{ORDER1}'")
    ok("another member cannot use the buyer's order", svc.q(grant(ORDER1, OTHER)) == 'refused')
    both = race([tab_a, tab_b], [grant(ORDER1)] * 2)
    ok('two deliveries of the same paid order both report granted', both == [('ok', 'granted')] * 2, both)
    ok('and leave one seat', svc.q(SEATS % MEMBER) == '1')
    ok('and one live access record', svc.rows(ACCESS % MEMBER) == [('t',)])
    svc.q(f"insert into public.journey_enrollments(profile_id, plan_id) values ('{MEMBER}','{PLAN}')", expect='23505')
    svc.q(f"insert into public.journey_plan_adoptions(profile_id, plan_id) values ('{MEMBER}','{PLAN}')", expect='23505')
    # Controlled clock: the purchase is placed on a fixed day (both rows are written in one transaction by
    # the grant, so they carry the same time). Everything after reads these stored times.
    svc.q(f"update public.journey_enrollments set started_at='{FIRST_DAY}' where profile_id='{MEMBER}'")
    svc.q(f"update public.journey_plan_adoptions set adopted_at='{FIRST_DAY}' where profile_id='{MEMBER}'")
    first_start = svc.q(f"select started_at from public.journey_enrollments where profile_id='{MEMBER}'")

    # ── Complete lesson one: twice, and from two clients at the same moment ────────────────────────
    ok('before any lesson, the next lesson is the first', svc.q(NEXT % MEMBER) == L1)
    both = race([tab_a, tab_b], [complete(MEMBER, L1)] * 2)
    ok('two clients completing the same lesson at once both succeed', [r[0] for r in both] == ['ok', 'ok'], both)
    ok('and record one completion', svc.q(DONE % MEMBER) == '1')
    first_done = svc.q(f"select completed_at from public.journey_lesson_progress where profile_id='{MEMBER}' and item_id='{L1}'")
    tab_a.q(complete(MEMBER, L1)); tab_b.q(complete(MEMBER, L1))
    ok('completing it again still records one', svc.q(DONE % MEMBER) == '1')
    ok('and keeps the first completion time', svc.q(f"select completed_at from public.journey_lesson_progress where profile_id='{MEMBER}' and item_id='{L1}'") == first_done)
    svc.q(f"insert into public.journey_lesson_progress(profile_id, plan_id, item_id) values ('{MEMBER}','{PLAN}','{L1}')", expect='23505')
    svc.q(f"insert into public.journey_lesson_progress(profile_id, plan_id, item_id) values ('{MEMBER}','{PLAN}','{uid(999)}')", expect='23503')
    # mirror: grantGemsOnce (lib/journeys/grants.ts), the claim that makes a phase reward once-only
    claim = f"insert into public.reward_grants(rule_key, profile_id, reward_kind, amount) values ('journey.phase:{WEEK1}','{MEMBER}','gems',10)"
    both = race([tab_a, tab_b], [claim] * 2)
    ok('two clients finishing a phase at once: one reward claim wins, one is refused', sorted(r[1] if r[0] == 'err' else 'won' for r in both) == ['23505', 'won'], both)

    # ── Resume on another device: the server's record is the only state ────────────────────────────
    ok('a third client (another device) is offered lesson two', phone.q(NEXT % MEMBER) == L2)
    as_member(phone, MEMBER)
    ok('row policy: the member reads their own progress on that device', phone.q("select count(*) from public.journey_lesson_progress") == '1')
    as_member(tab_b, OTHER)
    ok("row policy: another member cannot read the member's progress", tab_b.q("select count(*) from public.journey_lesson_progress") == '0')
    tab_b.q(f"insert into public.journey_lesson_progress(profile_id, plan_id, item_id) values ('{MEMBER}','{PLAN}','{L2}')", expect='42501')
    tab_b.q(f"delete from public.journey_lesson_progress where profile_id='{MEMBER}'")
    ok("row policy: another member cannot erase the member's progress", svc.q(DONE % MEMBER) == '1')
    ok("row policy: a member cannot read another member's seat or access record",
       tab_b.q("select (select count(*) from public.journey_enrollments) + (select count(*) from public.journey_plan_adoptions)") == '0')
    tab_b.q(f"insert into public.journey_plan_adoptions(profile_id, plan_id) values ('{OTHER}','{PLAN}')", expect='42501')
    ok('row policy: a member cannot give themselves access', svc.q(ACCESS % OTHER) is None)
    as_server(phone); as_server(tab_b)

    # ── Access ends (FAKED refund at Path A's boundary). Progress stays. ───────────────────────────
    revoke = lambda order: f"select public.revoke_refunded_commerce_journeys('{order}')"
    ok('a paid order cannot be revoked', svc.q(revoke(ORDER1)) == 'f')
    ok('access is still live', svc.q(ACCESS % MEMBER) == 't')
    svc.q(f"update public.commerce_orders set status='refunded' where id='{ORDER1}'")
    both = race([tab_a, tab_b], [revoke(ORDER1)] * 2)
    ok('two deliveries of the refund both complete', both == [('ok', 't')] * 2, both)
    ok('access is removed', svc.q(ACCESS % MEMBER) == 'f')
    ok('the seat is removed', svc.q(SEATS % MEMBER) == '0')
    ok('the completed lesson is still recorded', svc.q(DONE % MEMBER) == '1')
    ok('with its original completion time', svc.q(f"select completed_at from public.journey_lesson_progress where profile_id='{MEMBER}' and item_id='{L1}'") == first_done)
    ok('the refunded order cannot grant access again', svc.q(grant(ORDER1)) == 'refused')
    ok('access stays removed', svc.q(ACCESS % MEMBER) == 'f')

    # ── Access is restored (FAKED second purchase). The member picks up where they stopped. ────────
    svc.q(f"insert into public.commerce_orders values ('{ORDER2}', 'paid', '{MEMBER}')")
    svc.q(f"insert into public.commerce_order_items values ('{ORDER2}', '{PRODUCT}')")
    ok('a new paid order restores access', svc.q(grant(ORDER2)) == 'granted')
    ok('access is live again', svc.q(ACCESS % MEMBER) == 't')
    ok('with one seat', svc.q(SEATS % MEMBER) == '1')
    ok('the earlier completion is still there', svc.q(DONE % MEMBER) == '1')
    ok('and the next lesson is still lesson two', phone.q(NEXT % MEMBER) == L2)
    # Path A's grant makes a new seat, so on its own it starts the week count again. This is the state
    # the app's repair (keepFirstStartOnRestoredSeat in lib/journey-plans.ts) meets right after the grant.
    ok("Path A's grant alone starts the restored seat's week count again",
       svc.q(f"select started_at > '{first_start}'::timestamptz from public.journey_enrollments where profile_id='{MEMBER}'") == 't')
    ok('the access record still carries the day the member first held the Journey',
       svc.q(f"select adopted_at = '{FIRST_DAY}'::timestamptz from public.journey_plan_adoptions where profile_id='{MEMBER}'") == 't')
    # mirror: keepFirstStartOnRestoredSeat. Two reads, then one guarded write, as PostgREST sends them.
    seat_read = f"select started_at, order_id from public.journey_enrollments where profile_id='%s' and plan_id='{PLAN}' and run_id is null"
    first_read = f"select adopted_at from public.journey_plan_adoptions where plan_id='{PLAN}' and profile_id='%s'"
    def repair(client, who, order):
        """Returns how many seats the write moved."""
        seat = client.rows(seat_read % who); first = client.q(first_read % who)
        if not seat or seat[0][1] != order or first is None: return 'skipped'
        if client.q(f"select '{first}'::timestamptz < '{seat[0][0]}'::timestamptz") != 't': return 'skipped'
        return client.q(f"with u as (update public.journey_enrollments set started_at = '{first}' where profile_id='{who}' and plan_id='{PLAN}' "
                        f"and run_id is null and order_id='{order}' and started_at > '{first}' returning 1) select count(*) from u")
    # A third member buys today: their seat must not move when the first member's is repaired.
    svc.q(f"insert into public.commerce_orders values ('{ORDER3}', 'paid', '{OTHER}')")
    svc.q(f"insert into public.commerce_order_items values ('{ORDER3}', '{PRODUCT}')")
    ok('a third member buys the Journey today', svc.q(grant(ORDER3, OTHER)) == 'granted')
    other_start = svc.q(f"select started_at from public.journey_enrollments where profile_id='{OTHER}'")
    ok('a first purchase has nothing to repair', repair(svc, OTHER, ORDER3) == 'skipped')
    ok("the refunded order cannot move the new order's seat", repair(svc, MEMBER, ORDER1) == 'skipped')
    # Two deliveries of the restore reach the write at the same moment (both read before either wrote).
    write = (f"with u as (update public.journey_enrollments set started_at = '{FIRST_DAY}' where profile_id='{MEMBER}' and plan_id='{PLAN}' "
             f"and run_id is null and order_id='{ORDER2}' and started_at > '{FIRST_DAY}' returning 1) select count(*) from u")
    both = race([tab_a, tab_b], [write] * 2)
    ok('two deliveries of the repair at once: one moves the seat, the other finds it done', sorted(r[1] for r in both) == ['0', '1'], both)
    ok('the restored seat counts its weeks from the first day again',
       svc.q(f"select started_at = '{FIRST_DAY}'::timestamptz from public.journey_enrollments where profile_id='{MEMBER}'") == 't')
    ok('a later delivery has nothing left to repair', repair(phone, MEMBER, ORDER2) == 'skipped')
    ok('it is still one seat, on the new order', svc.rows(f"select count(*), min(order_id::text) from public.journey_enrollments where profile_id='{MEMBER}'") == [('1', ORDER2)])
    ok("the third member's seat did not move", svc.q(f"select started_at from public.journey_enrollments where profile_id='{OTHER}'") == other_start)
    # Controlled clock: three weeks after the first day, a Journey that opens a week at a time has
    # opened four weeks (mirror: unlockedPhaseCount in lib/journeys/schedule.ts, 7-day interval).
    weeks_open = (f"select floor(extract(epoch from ('{THREE_WEEKS_ON}'::timestamptz - started_at)) / (7 * 86400)) + 1 "
                  f"from public.journey_enrollments where profile_id='{MEMBER}'")
    ok('three weeks after the first day the member is in week four, not week one', svc.q(weeks_open) == '4')
    ok('with the earlier completion and the next lesson unchanged', (svc.q(DONE % MEMBER), phone.q(NEXT % MEMBER)) == ('1', L2))

    # ── Finishing: the last lesson from two clients stamps the seat once ───────────────────────────
    tab_a.q(complete(MEMBER, L2))
    both = race([tab_a, tab_b], [complete(MEMBER, L3)] * 2)
    ok('all three lessons are recorded once each', svc.q(DONE % MEMBER) == '3')
    ok('nothing is left to offer', phone.q(NEXT % MEMBER) is None)
    # mirror: stampEnrollmentComplete (lib/journeys/runs.ts)
    stamp = (f"with u as (update public.journey_enrollments set completed_at = now() where profile_id='{MEMBER}' "
             f"and plan_id='{PLAN}' and completed_at is null returning 1) select count(*) from u")
    both = race([tab_a, tab_b], [stamp] * 2)
    ok('two clients finishing at once stamp the seat exactly once', sorted(r[1] for r in both) == ['0', '1'], both)

    # ── Unpublish and delete: progress follows the Journey's rows, never another Journey's ─────────
    svc.q(f"update public.journey_plans set visibility='private' where id='{PLAN}'")
    as_member(tab_a, MEMBER)
    ok('row policy: back in draft, the enrolled member can no longer read a lesson by its id', tab_a.q(f"select count(*) from public.journey_plan_items where id='{L2}'") == '0')
    ok('and their own progress is still theirs to read', tab_a.q("select count(*) from public.journey_lesson_progress") == '3')

print(f'\n{passed} checks passed on real PostgreSQL')
