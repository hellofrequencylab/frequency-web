#!/usr/bin/env python3
"""The Quest on real PostgreSQL 17: a reward that was claimed and never paid is paid exactly once.
Run: PGFIX_DIR=<path-b>/bin python3 test/local-db/programs_quest_unpaid_claims.py

Proves supabase/migrations/20270402110300_quest_unpaid_claims_repair.sql on top of 20270402110100.
First it shows what the recovery pass did with an old unpaid claim before this file (nothing: the
settle function reads the claim as paid). Then that the repair pays it once: on a repeat, from
four clients at the same moment, and beside a purse being settled for the same member. And that
nobody already paid is paid again: a paid claim, a claim still inside the ten minute wait, a
purse paid before claims existed, and a ledger row that cannot be matched all pay nothing.

What is real: the repo's own SQL for reward_grants, journey_completions, award_zaps_atomic and
both proposals (the new one loaded twice). Independent database sessions race for real.
What is FAKED: the stub tables profiles, journey_plans, zap_transactions and gem_transactions,
and the old code's unpaid claim, which is written here as the row that code left behind (a claim
with no ledger row), backdated past the wait. The TypeScript that calls these functions
(lib/quest/complete.ts recoverJourneyRewards, lib/quest/recovery.ts) is covered by
lib/quest/recovery.test.ts with a mocked database."""
import json, os, sys, threading
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
MIG = Path(ROOT, 'supabase/migrations')
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
HOUSE, CREATOR, THIRD = uid(20), uid(21), uid(22)
SEASON, ROUNDS = 3, 12
passed = 0
def ok(name, cond, got=None):
    global passed
    if not cond: raise AssertionError(f'{name}: {got}')
    passed += 1; print('ok ', name)

STUBS = """
create table public.profiles (id uuid primary key, auth_user_id uuid unique, display_name text);
create table public.journey_plans (id uuid primary key, title text);
create table public.zap_transactions (id uuid primary key default gen_random_uuid(), profile_id uuid not null,
  action_type text not null, amount int not null, metadata jsonb, created_at timestamptz not null default now());
create table public.gem_transactions (id uuid primary key default gen_random_uuid(), profile_id uuid not null,
  action_type text not null, amount int not null, metadata jsonb, created_at timestamptz not null default now());
create function public.get_my_profile_id() returns uuid language sql stable security definer as
  $f$ select id from public.profiles where auth_user_id = auth.uid() $f$;
create function public.get_my_role() returns text language sql stable as $f$ select 'member'::text $f$;
"""
GRANTS = """grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
alter role service_role bypassrls;"""

def cut(suffix, start, end):
    files = [p for p in MIG.glob('*.sql') if p.stem.split('_', 1)[1] == suffix]
    assert len(files) == 1, (suffix, files)
    sql = files[0].read_text(); a = sql.index(start)
    return sql[a:sql.index(end, a) + len(end)]

def together(jobs):
    out = [None] * len(jobs); gate = threading.Barrier(len(jobs))
    def run(i):
        gate.wait()
        try: out[i] = jobs[i]()
        except Exception as e: out[i] = e
    ts = [threading.Thread(target=run, args=(i,)) for i in range(len(jobs))]
    [t.start() for t in ts]; [t.join() for t in ts]
    for o in out:
        if isinstance(o, Exception): raise o
    return out

count = lambda c, sql: int(c.q('select count(*) from ' + sql))
AGO = "now() - interval '1 hour'"

with pgfix.database() as db:
    svc = db.client(); clients = [db.client() for _ in range(4)]
    svc.q(STUBS)
    db.migration(svc, 'reward_grants', ROOT)
    svc.q(cut('quest_completion_model', 'CREATE TABLE IF NOT EXISTS public.journey_completions', "RLS: member reads own; writes service-role only. ADR-TBD.';"))
    db.migration(svc, 'award_zaps_atomic', ROOT)
    # Only the finish purse function of 110100 is needed here; its other two need tables this script leaves out.
    svc.q(cut('quest_rewards_settle_once', 'create or replace function public.settle_journey_finish_purse', 'to service_role;'))
    snap = "select string_agg(p.proname || pg_get_functiondef(p.oid) || coalesce(p.proacl::text,''), '|' order by p.proname) from pg_proc p where p.pronamespace='public'::regnamespace"
    db.migration(svc, 'quest_unpaid_claims_repair', ROOT); first = svc.q(snap)
    db.migration(svc, 'quest_unpaid_claims_repair', ROOT)
    ok('the proposal loads twice and leaves every function and grant the same', svc.q(snap) == first)
    svc.q(GRANTS)
    svc.q(f"insert into public.journey_plans values ('{HOUSE}','House Journey'), ('{CREATOR}','Creator Journey'), ('{THIRD}','Third Journey')")
    for c in [svc] + clients: c.q('set role service_role')

    def member(n):
        p = uid(1000 + n); svc.q(f"insert into public.profiles values ('{p}', '{uid(5000 + n)}', 'Local Member {n}')"); return p
    def completion(p, j, at=AGO): svc.q(f"insert into public.journey_completions(profile_id, journey_id, season, completed_at) values ('{p}','{j}',{SEASON},{at})")
    fkey = lambda p, j: f'journey.finish.zaps:{p}:{j}:{SEASON}'
    def claim(p, key, kind='zaps', amount=75, at=AGO): svc.q(f"insert into public.reward_grants(rule_key, profile_id, reward_kind, amount, granted_at) values ('{key}','{p}','{kind}',{amount},{at})")
    def paid_row(p, action='journey_finished', table='zap_transactions', amount=75, meta='{}', at=AGO):
        svc.q(f"insert into public.{table}(profile_id, action_type, amount, metadata, created_at) values ('{p}','{action}',{amount},'{meta}',{at})")
    ledger = lambda p, action='journey_finished', table='zap_transactions': count(svc, f"public.{table} where profile_id='{p}' and action_type='{action}'")
    def repair(c, p, amount=75, cap='null'): return json.loads(c.q(f"select public.repair_unpaid_quest_claims('{p}',{amount},{cap})"))
    def purse(c, p, j): return c.q(f"select public.settle_journey_finish_purse('{p}','{j}',{SEASON},75,null,75) ->> 'paid'") == 'true'
    def candidates(limit=200): return {r[0] for r in svc.rows(f"select public.quest_reward_recovery_candidates({SEASON},{limit})")}
    NONE = {'finish': 0, 'expression_zaps': 0, 'expression_gems': 0}

    # ── What the recovery pass did with an old unpaid claim before this file ────────────────────
    p = stuck = member(1); completion(p, HOUSE); claim(p, fkey(p, HOUSE))
    ok('BEFORE: the settle step of the recovery pass reads an old unpaid claim as paid and pays nothing',
       [purse(c, p, HOUSE) for c in clients[:3]] == [False] * 3 and ledger(p) == 0)

    # ── Journey finish purse: paid once ──────────────────────────────────────────────────────────
    ok('the repair pays that purse', repair(clients[0], p) == {**NONE, 'finish': 1} and ledger(p) == 1, ledger(p))
    ok('a second and a third repair pay nothing more', [repair(c, p) for c in clients[1:3]] == [NONE, NONE] and ledger(p) == 1)
    ok('and the settle step still pays nothing for it', purse(clients[0], p, HOUSE) is False and ledger(p) == 1)
    for r in range(ROUNDS):
        p = member(100 + r); completion(p, HOUSE); claim(p, fkey(p, HOUSE))
        won = together([lambda c=c: repair(c, p)['finish'] for c in clients]); repair(clients[r % 4], p)
        if (sorted(won), ledger(p)) != ([0, 0, 0, 1], 1): raise AssertionError(('repair race', r, won, ledger(p)))
    ok(f'four clients repairing one member at the same moment pay one purse ({ROUNDS} rounds)', True)

    # ── Nobody already paid is paid again ────────────────────────────────────────────────────────
    p = paid = member(2); completion(p, HOUSE); claim(p, fkey(p, HOUSE)); paid_row(p)
    ok('a claim with its Zaps behind it is not paid again', repair(clients[0], p) == NONE and ledger(p) == 1)
    p = young = member(3); completion(p, HOUSE, at='now()'); claim(p, fkey(p, HOUSE), at='now()')
    ok('a claim younger than ten minutes may still be on its way to paying, so it is left alone', repair(clients[0], p) == NONE and ledger(p) == 0)
    svc.q(f"update public.reward_grants set granted_at = now() - interval '11 minutes' where profile_id='{p}'")
    ok('once it is older than the wait it is paid, once', (repair(clients[0], p)['finish'], repair(clients[1], p)['finish'], ledger(p)) == (1, 0, 1))
    p = member(4)
    for j in (HOUSE, CREATOR, THIRD): completion(p, j); claim(p, fkey(p, j))
    paid_row(p); paid_row(p)
    ok('three claims with two paid: one purse is owed and one is paid', (repair(clients[0], p)['finish'], repair(clients[1], p)['finish'], ledger(p)) == (1, 0, 3))
    p = member(5); completion(p, HOUSE); claim(p, fkey(p, HOUSE)); paid_row(p, at="now() - interval '30 days'")
    ok('a purse paid long before the first claim is not mistaken for this claim: the claim is paid', (repair(clients[0], p)['finish'], ledger(p)) == (1, 2))
    p = member(6); completion(p, HOUSE); claim(p, fkey(p, HOUSE)); completion(p, CREATOR); paid_row(p, at="now() - interval '5 minutes'")
    ok('when the ledger cannot say which purse a payment was for, the member is not paid on a guess', repair(clients[0], p) == NONE and ledger(p) == 1)
    p = member(7); completion(p, HOUSE); claim(p, fkey(p, HOUSE))
    ok('a refused award (daily cap reached) pays nothing, and a later pass pays once',
       (repair(clients[0], p, cap=0), repair(clients[1], p)['finish'], repair(clients[2], p)['finish'], ledger(p)) == (NONE, 1, 0, 1))
    p = off = member(8); completion(p, HOUSE); claim(p, fkey(p, HOUSE))
    ok('a purse that is switched off (amount 0) pays nothing', repair(clients[0], p, amount=0) == NONE and ledger(p) == 0)
    p = member(9)
    ok('a member with no claims is owed nothing', repair(clients[0], p) == NONE and ledger(p) == 0)

    # ── Beside a purse being settled for the same member ────────────────────────────────────────
    for r in range(ROUNDS):
        p = member(200 + r); completion(p, HOUSE); claim(p, fkey(p, HOUSE)); completion(p, CREATOR)
        together([lambda: repair(clients[0], p), lambda: purse(clients[1], p, CREATOR), lambda: repair(clients[2], p), lambda: purse(clients[3], p, CREATOR)])
        purse(clients[(r + 1) % 4], p, CREATOR)
        now = ledger(p)
        if now not in (1, 2): raise AssertionError(('repair beside settle, during', r, now))
        # A payment made inside the wait counts against the member until its own claim is old enough,
        # so the unpaid claim can wait up to ten minutes more. Age the new claim and it is paid.
        svc.q(f"update public.reward_grants set granted_at = {AGO} where profile_id='{p}'")
        repair(clients[r % 4], p); repair(clients[(r + 2) % 4], p)
        got = (ledger(p), count(svc, f"public.reward_grants where profile_id='{p}'"))
        if got != (2, 2): raise AssertionError(('repair beside settle', r, got))
    ok(f'a repair racing the settle of another completion: two completions, two purses, never three ({ROUNDS} rounds)', True)

    # ── Expression purse: each claim against the ledger rows for its own Journey and season ─────
    ekey = lambda mode, p, j=HOUSE: f'expression.{mode}:{p}:{j}:{SEASON}'
    keyed = '{"journeyId":"%s","season":%d}' % (HOUSE, SEASON)
    ex = lambda p: (ledger(p, 'expression_challenge'), ledger(p, 'expression_challenge', 'gem_transactions'))
    p = ex_circle = member(20); claim(p, ekey('circle', p), 'zaps', 50)
    ok('an unpaid Circle claim is paid its Zaps once', (repair(clients[0], p), repair(clients[1], p), ex(p)) == ({**NONE, 'expression_zaps': 1}, NONE, (1, 0)))
    ok('the repaired row carries the Journey, the season and the claimed amount',
       svc.rows(f"select amount, metadata ->> 'journeyId', metadata ->> 'season', metadata ->> 'repair' from public.zap_transactions where profile_id='{p}'") == [('50', HOUSE, str(SEASON), 'unpaid_claim')])
    p = member(21); claim(p, ekey('online', p), 'gems', 30)
    ok('an unpaid online claim is paid its Gems once', (repair(clients[0], p), repair(clients[1], p), ex(p)) == ({**NONE, 'expression_gems': 1}, NONE, (0, 1)))
    for r in range(ROUNDS):
        p = member(300 + r); mode = ('circle', 'online')[r % 2]; claim(p, ekey(mode, p), 'zaps' if mode == 'circle' else 'gems', 50 if mode == 'circle' else 30)
        together([lambda c=c: repair(c, p) for c in clients]); repair(clients[r % 4], p)
        if sum(ex(p)) != 1: raise AssertionError(('expression repair race', r, ex(p)))
    ok(f'four clients repairing one Expression claim pay one purse ({ROUNDS} rounds)', True)
    p = member(22); claim(p, ekey('circle', p), 'zaps', 50); paid_row(p, 'expression_challenge', amount=50, meta=keyed)
    ok('a paid Expression claim is not paid again', repair(clients[0], p) == NONE and ex(p) == (1, 0))
    p = member(23); claim(p, ekey('circle', p), 'zaps', 50); paid_row(p, 'expression_challenge', 'gem_transactions', 30, keyed)
    ok('a purse already paid in the other mode is not paid again', repair(clients[0], p) == NONE and ex(p) == (0, 1))
    p = member(24); claim(p, ekey('online', p), 'gems', 30); paid_row(p, 'expression_challenge', 'gem_transactions', 30, '{}')
    ok('a ledger row with no Journey on it cancels one unmatched claim instead of being ignored', repair(clients[0], p) == NONE and ex(p) == (0, 1))
    p = member(25); claim(p, ekey('circle', p), 'zaps', 50, at='now()')
    ok('an Expression claim younger than ten minutes is left alone', repair(clients[0], p) == NONE and ex(p) == (0, 0))
    p = member(26); claim(p, ekey('circle', p), 'zaps', 50); claim(p, ekey('online', p, CREATOR), 'gems', 30); paid_row(p, 'expression_challenge', 'gem_transactions', 30, '{"journeyId":"%s","season":%d}' % (CREATOR, SEASON))
    ok('two Journeys: only the unpaid one is paid', repair(clients[0], p) == {**NONE, 'expression_zaps': 1} and ex(p) == (1, 1))

    # ── Who the scheduled pass looks at ──────────────────────────────────────────────────────────
    unclaimed = member(40); completion(unclaimed, HOUSE)
    fresh = member(41); completion(fresh, HOUSE, at='now()')
    last_season = member(42); svc.q(f"insert into public.journey_completions(profile_id, journey_id, season, completed_at) values ('{last_season}','{HOUSE}',{SEASON - 1},{AGO})")
    owed_finish = member(43); completion(owed_finish, HOUSE); claim(owed_finish, fkey(owed_finish, HOUSE))
    owed_express = member(44); claim(owed_express, ekey('online', owed_express), 'gems', 30)
    got = candidates()
    ok('the pass is pointed at an unclaimed completion, an unpaid finish claim and an unpaid Expression claim', {unclaimed, owed_finish, owed_express, off} <= got, got)
    ok('and not at a paid member, a repaired one, a completion still inside the wait, or last season', not ({paid, stuck, young, ex_circle, fresh, last_season} & got), got)
    ok('it never returns more than it was asked for (and at least one, at most 200)', (len(candidates(2)), len(candidates(0)), len(candidates(100000)) <= 200) == (2, 1, True))
    purse(clients[0], unclaimed, HOUSE); repair(clients[0], owed_finish); repair(clients[0], owed_express)
    ok('a member the pass has settled drops off the list', not ({unclaimed, owed_finish, owed_express} & candidates()))

    # ── Only the service role may call them ─────────────────────────────────────────────────────
    m = clients[3]; m.q(f"reset role; select set_config('request.jwt.claim.sub', '{uid(5001)}', false); set role authenticated")
    m.q(f"select public.repair_unpaid_quest_claims('{stuck}',75,null)", expect='42501')
    m.q(f"select public.quest_reward_recovery_candidates({SEASON},10)", expect='42501')
    m.q('reset role; set role anon')
    m.q(f"select public.repair_unpaid_quest_claims('{stuck}',75,null)", expect='42501')
    m.q(f"select public.quest_reward_recovery_candidates({SEASON},10)", expect='42501')
    ok('a signed-in member and a signed-out visitor are refused both functions (42501)', True)

    # ── Rollback ─────────────────────────────────────────────────────────────────────────────────
    svc.q('reset role; drop function public.repair_unpaid_quest_claims(uuid, integer, integer); drop function public.quest_reward_recovery_candidates(integer, integer)')
    ok('the rollback in the header removes both functions and nothing else', count(svc, "pg_proc where pronamespace='public'::regnamespace and proname in ('repair_unpaid_quest_claims','quest_reward_recovery_candidates')") == 0
       and count(svc, "pg_proc where pronamespace='public'::regnamespace and proname = 'settle_journey_finish_purse'") == 1)

print(f'{passed} checks passed on real PostgreSQL')
