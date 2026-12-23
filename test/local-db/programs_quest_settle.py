#!/usr/bin/env python3
"""Programs and The Quest on real PostgreSQL 17: an interrupted reward is finished exactly once.
Run: PGFIX_DIR=<path-b>/bin python3 test/local-db/programs_quest_settle.py

Proves supabase/migrations/20270402110100_quest_rewards_settle_once.sql. For the Expression
Challenge purse, the Journey finish purse and the Trophy badge it shows the stuck state the old
write order leaves, then that the new function pays once: after a failure INJECTED between the
steps, from four independent clients at the same moment, and on any number of retries.

What is real: the repo's own SQL for challenge_progress, reward_grants, journey_completions,
store_items, store_redemptions, award_zaps_atomic and the proposal itself (loaded twice). Their
keys, locks and grants decide every result. Independent database sessions race for real.

What is MIRRORED: old_express(), old_purse() and old_badge() repeat, one statement per
transaction as the app's service-role client sends them, the old paths in lib/quest/expression.ts,
lib/quest/complete.ts and lib/awards/cosmetics.ts. The TypeScript that calls the new functions is
covered by lib/quest/settle.test.ts (mocked).

What is INJECTED: a failure is a trigger on the ledger table that raises while `fault.on` is set
for that session's transaction, so the statement inside the function fails the way a dropped
connection or a constraint would. What is FAKED: eligibility (every member here has met the bar)
and the stub tables profiles, journey_plans, zap_transactions and gem_transactions."""
import os, sys, threading
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
MIG = Path(ROOT, 'supabase/migrations')
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
HOUSE, CREATOR, CH = uid(20), uid(21), uid(40)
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
create function public.fault() returns trigger language plpgsql as $f$ begin
  if current_setting('fault.on', true) = tg_table_name then raise exception 'injected failure on %', tg_table_name; end if;
  return new; end $f$;
create trigger fault before insert on public.zap_transactions for each row execute function public.fault();
create trigger fault before insert on public.gem_transactions for each row execute function public.fault();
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
def claim(c, key, profile, kind, amount):
    try: c.q(f"insert into public.reward_grants(rule_key, profile_id, reward_kind, amount) values ('{key}','{profile}','{kind}',{amount})"); return True
    except AssertionError as e:
        if str(e).startswith('23505'): return False
        raise
def write(c, sql):
    """One app statement. False when it failed (the app reads the error and carries on)."""
    try: c.q(sql); return True
    except AssertionError: return False

def old_express(c, p, mode, fail_ledger=False):
    """mirror: completeExpressionChallenge before this round. Returns what it paid."""
    row = c.rows(f"select id, completed_at from public.challenge_progress where profile_id='{p}' and challenge_id='{CH}'")
    if row: fresh = row[0][1] is None and c.q(f"update public.challenge_progress set completed_at=now() where id='{row[0][0]}' and completed_at is null returning id") is not None
    else: fresh = write(c, f"insert into public.challenge_progress(profile_id, challenge_id, completed_at) values ('{p}','{CH}',now())")
    if not fresh: return None
    kind, table, amount = ('circle', 'zap_transactions', 50) if mode == 'circle' else ('online', 'gem_transactions', 30)
    key = f'expression.{kind}:{p}:{HOUSE}:{SEASON}'
    if not claim(c, key, p, 'zaps' if mode == 'circle' else 'gems', amount): return None
    sql = f"insert into public.{table}(profile_id, action_type, amount, metadata) values ('{p}','expression_challenge',{amount},'{{\"journeyId\":\"{HOUSE}\",\"season\":{SEASON}}}')"
    if fail_ledger or not write(c, sql):
        c.q(f"delete from public.reward_grants where rule_key='{key}' and profile_id='{p}'"); return None   # the claim is released, the mark stays
    return mode

def express(c, p, mode, fault=None):
    """The new path: one call. Returns (zaps, gems), or 'failed' when the function raised."""
    sql = f"select public.settle_expression_purse('{p}','{CH}','{HOUSE}',{SEASON},'{mode}',null,50,30)"
    if fault: sql = f"begin; set local fault.on = '{fault}'; {sql}; commit"
    try: out = c.q(sql)
    except AssertionError:
        c.q('rollback'); return 'failed'
    import json; j = json.loads(out); return (j['zaps'], j['gems'])

def purse(c, p, journey, cap='null', fault=None):
    sql = f"select public.settle_journey_finish_purse('{p}','{journey}',{SEASON},75,{cap},75) ->> 'paid'"
    if fault: sql = f"begin; set local fault.on = '{fault}'; {sql}; commit"
    try: return c.q(sql) == 'true'
    except AssertionError:
        c.q('rollback'); return 'failed'

badge = lambda c, p, slug='journey-badge-mind': c.q(f"select public.grant_store_item_once('{p}','{slug}') ->> 'granted'") == 'true'

with pgfix.database() as db:
    svc = db.client(); clients = [db.client() for _ in range(4)]
    svc.q(STUBS)
    svc.q(cut('gamification', 'CREATE TYPE achievement_tier', "CREATE TYPE challenge_difficulty AS ENUM ('easy', 'normal', 'hard', 'legendary');"))
    svc.q(cut('gamification', 'CREATE TABLE season_challenges', 'CREATE INDEX idx_challenge_progress_completed ON challenge_progress (completed_at) WHERE completed_at IS NOT NULL;'))
    db.migration(svc, 'reward_grants', ROOT)
    svc.q(cut('quest_completion_model', 'CREATE TABLE IF NOT EXISTS public.journey_completions', "RLS: member reads own; writes service-role only. ADR-TBD.';"))
    svc.q(cut('quest_completion_model', 'ALTER TABLE public.season_challenges\n  ADD COLUMN IF NOT EXISTS journey_id', 'ON DELETE SET NULL;'))
    svc.q(cut('gem_store', 'CREATE TYPE store_category', 'CREATE INDEX idx_store_redemptions_item    ON store_redemptions (item_id);'))
    db.migration(svc, 'award_zaps_atomic', ROOT)
    snap = "select string_agg(p.proname || pg_get_functiondef(p.oid) || coalesce(p.proacl::text,''), '|' order by p.proname) from pg_proc p where p.pronamespace='public'::regnamespace"
    db.migration(svc, 'quest_rewards_settle_once', ROOT); first = svc.q(snap)
    db.migration(svc, 'quest_rewards_settle_once', ROOT)
    ok('the proposal loads twice and leaves every function and grant the same', svc.q(snap) == first)
    svc.q(GRANTS)
    svc.q(f"insert into public.journey_plans values ('{HOUSE}','House Journey'), ('{CREATOR}','Creator Journey')")
    svc.q(f"insert into public.season_challenges(id, season, slug, name, description, category, journey_id) values ('{CH}',{SEASON},'express','Expression','Share it','seasonal','{HOUSE}')")
    svc.q("""insert into public.store_items(slug, name, description, category, gem_cost, is_active) values
      ('journey-badge-mind','Mind badge','Trophy','cosmetic',0,false), ('full-spectrum-banner','Full Spectrum','Banner','cosmetic',0,false)""")
    for c in [svc] + clients: c.q('set role service_role')
    def member(n):
        p = uid(1000 + n); svc.q(f"insert into public.profiles values ('{p}', '{uid(5000 + n)}', 'Local Member {n}')"); return p
    ledger = lambda p, table, action: count(svc, f"public.{table} where profile_id='{p}' and action_type='{action}'")
    purses = lambda p: ledger(p, 'zap_transactions', 'expression_challenge') + ledger(p, 'gem_transactions', 'expression_challenge')
    marks = lambda p: count(svc, f"public.challenge_progress where profile_id='{p}' and completed_at is not null")
    claims = lambda p, like: count(svc, f"public.reward_grants where profile_id='{p}' and rule_key like '{like}%'")

    # ── Expression purse: the stuck state, then the repair ──────────────────────────────────────
    p = member(1)
    old_express(clients[0], p, 'circle', fail_ledger=True)
    ok('old path: an award that fails after the mark leaves a finished challenge and no purse', (marks(p), purses(p), claims(p, 'expression.')) == (1, 0, 0))
    ok('old path: every later submit pays nothing', [old_express(clients[i % 2], p, m) for i, m in enumerate(('circle', 'online', 'circle'))] == [None] * 3 and purses(p) == 0)
    paid = together([lambda c=c, m=m: express(c, p, m) for c, m in zip(clients, ('circle', 'online', 'online', 'circle'))])
    ok('four submits in two modes repay that purse exactly once', (purses(p), sorted(sum(x) for x in paid)[:3], claims(p, 'expression.')) == (1, [0, 0, 0], 1), paid)
    ok('a fifth submit pays nothing more', express(clients[1], p, 'online') == (0, 0) and purses(p) == 1)

    for r in range(ROUNDS):
        p = member(100 + r); mode, table = (('circle', 'zap_transactions'), ('online', 'gem_transactions'))[r % 2]
        if r % 3 == 0: svc.q(f"insert into public.challenge_progress(profile_id, challenge_id) values ('{p}','{CH}')")   # an open counter row
        if express(clients[0], p, mode, fault=table) != 'failed': raise AssertionError(('fault did not fire', r))
        if (marks(p), purses(p), claims(p, 'expression.')) != (0, 0, 0): raise AssertionError(('half written', r, marks(p), purses(p)))
        paid = together([lambda c=c, m=m: express(c, p, m) for c, m in zip(clients, ('circle', 'online', 'online', 'circle'))])
        express(clients[r % 4], p, mode)
        if (marks(p), purses(p), claims(p, 'expression.'), len([x for x in paid if sum(x)])) != (1, 1, 1, 1): raise AssertionError(('expression', r, paid))
    ok(f'a failure injected between the mark and the ledger writes nothing, and four clients then pay one purse ({ROUNDS} rounds)', True)

    p = member(2)
    svc.q(f"insert into public.challenge_progress(profile_id, challenge_id, completed_at) values ('{p}','{CH}',now())")
    svc.q(f"insert into public.gem_transactions(profile_id, action_type, amount, metadata) values ('{p}','expression_challenge',30,'{{\"journeyId\":\"{HOUSE}\",\"season\":{SEASON}}}')")
    ok('a purse already in the ledger with no claim row is not paid a second time', express(clients[0], p, 'circle') == (0, 0) and purses(p) == 1)
    clients[0].q(f"select public.settle_expression_purse('{p}','{CH}','{HOUSE}',{SEASON},'both',null,50,30)", expect='P0001')
    ok('a mode that is neither circle nor online is refused', True)

    # ── Journey finish purse ─────────────────────────────────────────────────────────────────────
    p = member(3)
    ok('no completion, no purse', purse(clients[0], p, HOUSE) is False and ledger(p, 'zap_transactions', 'journey_finished') == 0)
    for r in range(ROUNDS):
        p = member(200 + r); j = (HOUSE, CREATOR)[r % 2]
        svc.q(f"insert into public.journey_completions(profile_id, journey_id, season) values ('{p}','{j}',{SEASON})")   # the request then stopped
        if purse(clients[0], p, j, fault='zap_transactions') != 'failed': raise AssertionError(('fault did not fire', r))
        if (ledger(p, 'zap_transactions', 'journey_finished'), claims(p, 'journey.finish.zaps')) != (0, 0): raise AssertionError(('half written purse', r))
        won = together([lambda c=c: purse(c, p, j) for c in clients]); purse(clients[r % 4], p, j)
        if (won.count(True), ledger(p, 'zap_transactions', 'journey_finished'), claims(p, 'journey.finish.zaps')) != (1, 1, 1): raise AssertionError(('purse', r, won))
    ok(f'a house and a creator completion whose purse failed are each paid once by four retrying clients ({ROUNDS} rounds)', True)
    p = member(4); svc.q(f"insert into public.journey_completions(profile_id, journey_id, season) values ('{p}','{HOUSE}',{SEASON})")
    ok('an award the daily cap refuses claims nothing, so a later call can still pay',
       (purse(clients[0], p, HOUSE, cap=0), claims(p, 'journey.finish.zaps'), purse(clients[1], p, HOUSE), ledger(p, 'zap_transactions', 'journey_finished')) == (False, 0, True, 1))
    p = member(5); svc.q(f"insert into public.journey_completions(profile_id, journey_id, season) values ('{p}','{HOUSE}',{SEASON})")
    claim(svc, f'journey.finish.zaps:{p}:{HOUSE}:{SEASON}', p, 'zaps', 75)
    ok('KNOWN LIMIT: a claim the old code left with no Zaps behind it still reads as paid', purse(clients[0], p, HOUSE) is False and ledger(p, 'zap_transactions', 'journey_finished') == 0)

    # ── Trophy badge ─────────────────────────────────────────────────────────────────────────────
    p = member(6); item = svc.q("select id from public.store_items where slug='journey-badge-mind'")
    held = lambda p: count(svc, f"public.store_redemptions where profile_id='{p}' and item_id='{item}'")
    reads = [c.q(f"select id from public.store_redemptions where profile_id='{p}' and item_id='{item}' limit 1") for c in clients[:2]]
    for c in clients[:2]: c.q(f"insert into public.store_redemptions(profile_id, item_id, gems_spent) values ('{p}','{item}',0)")
    ok('old path: two grants that both read "not held" add two badges', reads == [None, None] and held(p) == 2)
    for r in range(ROUNDS):
        p = member(300 + r)
        won = together([lambda c=c: badge(c, p) for c in clients]); badge(clients[r % 4], p)
        if (won.count(True), held(p)) != (1, 1): raise AssertionError(('badge', r, won, held(p)))
    ok(f'four clients recovering the Trophy of one interrupted completion add one badge ({ROUNDS} rounds)', True)
    ok('a badge that is not in the store grants nothing', badge(clients[0], p, 'no-such-badge') is False)

    # ── Both kinds of Journey advance The Quest once, whole, after an interruption ───────────────
    p = member(7)
    for j in (HOUSE, CREATOR):
        svc.q(f"insert into public.journey_completions(profile_id, journey_id, season) values ('{p}','{j}',{SEASON})")
        together([lambda c=c: (purse(c, p, j), badge(c, p)) for c in clients])
    ok('a Frequency Journey and a creator Journey each count once, pay one purse each and mint one badge',
       (count(svc, f"public.journey_completions where profile_id='{p}' and season={SEASON}"), ledger(p, 'zap_transactions', 'journey_finished'), held(p)) == (2, 2, 1))

    # ── Only the service role may call them ─────────────────────────────────────────────────────
    m = clients[3]; m.q(f"reset role; select set_config('request.jwt.claim.sub', '{uid(5007)}', false); set role authenticated")
    m.q(f"select public.settle_expression_purse('{p}','{CH}','{HOUSE}',{SEASON},'circle',null,50,30)", expect='42501')
    m.q(f"select public.settle_journey_finish_purse('{p}','{HOUSE}',{SEASON},75,null,75)", expect='42501')
    m.q(f"select public.grant_store_item_once('{p}','full-spectrum-banner')", expect='42501')
    m.q('reset role; set role anon')
    m.q(f"select public.grant_store_item_once('{p}','full-spectrum-banner')", expect='42501')
    ok('a signed-in member and a signed-out visitor are refused all three functions (42501)', True)

print(f'{passed} checks passed on real PostgreSQL')
