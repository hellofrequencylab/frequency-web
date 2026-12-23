#!/usr/bin/env python3
"""Programs and The Quest on real PostgreSQL 17: a Frequency (house) Journey and a creator
(independent) Journey are each completed by two clients at the same moment and then retried. Each
reward must exist exactly once afterwards.
Run: PGFIX_DIR=<path-b>/bin python3 test/local-db/programs_quest_rewards.py

What is real here: the repo's own SQL for journey_completions (cut verbatim from
*_quest_completion_model.sql, whose other sections wipe and reseed a whole season), reward_grants,
claim_season_certificate, award_zaps_atomic, and season_challenges + challenge_progress (cut
verbatim from *_gamification.sql). Their unique keys, row policies and advisory locks decide every
result below. Independent database sessions race for real.

What is MIRRORED: complete() repeats, statement for statement and one transaction per statement as
the app's service-role client sends them, the write order of tryCompleteJourney in
lib/quest/complete.ts, including the retry branch. express() repeats completeExpressionChallenge in
lib/quest/expression.ts. The TypeScript itself is covered by the vitest files beside it.

What is FAKED: eligibility. Every call here is for a member who has already met the 14-day bar; the
day and window rules are proven in lib/quest/*.test.ts. profiles, journey_plans, zap_transactions
and gem_transactions are stub tables with only the columns these statements touch."""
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
MEMBER, OTHER = uid(1), uid(2)                 # Local Member, Sample Visitor
AUTH = {MEMBER: uid(101), OTHER: uid(102)}
HOUSE, CREATOR, THIRD = uid(20), uid(21), uid(22)
SEASON = 3
ROUNDS = 12                                    # every race is repeated with fresh members

passed = 0
def ok(name, cond, got=None):
    global passed
    if not cond: raise AssertionError(f'{name}: {got}')
    passed += 1; print('ok ', name)

STUBS = """
create table public.profiles (id uuid primary key, auth_user_id uuid unique, display_name text);
create table public.journey_plans (id uuid primary key, title text, official boolean not null default false,
  ranked_eligible boolean not null default true, completion_gems int not null default 0);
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
    """A verbatim slice of one repo migration, from `start` through `end` inclusive."""
    files = [p for p in MIG.glob('*.sql') if p.stem.split('_', 1)[1] == suffix]
    assert len(files) == 1, (suffix, files)
    sql = files[0].read_text(); a = sql.index(start)
    return sql[a:sql.index(end, a) + len(end)]

def together(jobs):
    """Run the callables at the same moment on their own threads; return their results in order."""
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

def claim(c, key, profile, kind, amount):
    """mirror: the reward_grants claim. True only for the insert that wins the unique key."""
    try:
        c.q(f"insert into public.reward_grants(rule_key, profile_id, reward_kind, amount) values ('{key}','{profile}','{kind}',{amount})")
        return True
    except AssertionError as e:
        if str(e).startswith('23505'): return False
        raise

def settle(c, profile, journey):
    """mirror: raiseSeasonRank's count, grantJourneyCompletionGems, grantCertificate."""
    gems = int(c.q(f"select completion_gems from public.journey_plans where id='{journey}'"))
    if gems > 0 and claim(c, f'journey.finish.gems:{journey}', profile, 'gems', gems):
        c.q(f"insert into public.gem_transactions(profile_id, action_type, amount) values ('{profile}','journey_reward',{gems})")
    if c.q(f"select public.claim_season_certificate('{profile}', {SEASON})") == 't':
        c.q(f"insert into public.gem_transactions(profile_id, action_type, amount) values ('{profile}','certificate_bonus',100)")

def purse(c, profile, journey):
    if not claim(c, f'journey.finish.zaps:{profile}:{journey}:{SEASON}', profile, 'zaps', 75): return False
    c.q(f"select public.award_zaps_atomic('{profile}', 'journey_finished', 75, null, '{{}}'::jsonb)")
    return True

def complete(c, profile, journey, die_after_record=False):
    """mirror: tryCompleteJourney (lib/quest/complete.ts). Returns 'fresh' or 'already'."""
    fresh = c.q(f"insert into public.journey_completions(profile_id, journey_id, season) values ('{profile}','{journey}',{SEASON}) "
                "on conflict (profile_id, journey_id, season) do nothing returning id")
    if die_after_record: return 'died'
    if fresh is None:
        if purse(c, profile, journey): settle(c, profile, journey)   # the interrupted-completion branch
        return 'already'
    purse(c, profile, journey)
    settle(c, profile, journey)
    return 'fresh'

def express(c, profile, challenge, mode, journey):
    """mirror: completeExpressionChallenge (lib/quest/expression.ts). Returns what this call paid."""
    row = c.rows(f"select id, completed_at from public.challenge_progress where profile_id='{profile}' and challenge_id='{challenge}'")
    if row:
        fresh = row[0][1] is None and c.q(f"update public.challenge_progress set completed_at = now() where id='{row[0][0]}' and completed_at is null returning id") is not None
    else:
        try:
            c.q(f"insert into public.challenge_progress(profile_id, challenge_id, completed_at) values ('{profile}','{challenge}', now())"); fresh = True
        except AssertionError as e:
            if not str(e).startswith('23505'): raise
            fresh = False
    if not fresh: return None
    if mode == 'circle':
        if claim(c, f'expression.circle:{profile}:{journey}:{SEASON}', profile, 'zaps', 50):
            c.q(f"insert into public.zap_transactions(profile_id, action_type, amount) values ('{profile}','expression_challenge',50)"); return 'zaps'
    elif claim(c, f'expression.online:{profile}:{journey}:{SEASON}', profile, 'gems', 30):
        c.q(f"insert into public.gem_transactions(profile_id, action_type, amount) values ('{profile}','expression_challenge',30)"); return 'gems'
    return None

count = lambda c, sql: int(c.q('select count(*) from ' + sql))

with pgfix.database() as db:
    svc = db.client(); clients = [db.client() for _ in range(4)]
    svc.q(STUBS)
    svc.q(cut('gamification', 'CREATE TYPE achievement_tier', "CREATE TYPE challenge_difficulty AS ENUM ('easy', 'normal', 'hard', 'legendary');"))
    svc.q(cut('gamification', 'CREATE TABLE season_challenges', 'CREATE INDEX idx_challenge_progress_completed ON challenge_progress (completed_at) WHERE completed_at IS NOT NULL;'))
    db.migration(svc, 'reward_grants', ROOT)
    svc.q(cut('quest_completion_model', 'CREATE TABLE IF NOT EXISTS public.journey_completions', "RLS: member reads own; writes service-role only. ADR-TBD.';"))
    svc.q(cut('quest_completion_model', 'ALTER TABLE public.season_challenges\n  ADD COLUMN IF NOT EXISTS journey_id', 'ON DELETE SET NULL;'))
    db.migration(svc, 'capstone_claim_rpc', ROOT)
    db.migration(svc, 'award_zaps_atomic', ROOT)
    svc.q('alter table public.challenge_progress enable row level security')  # as *_gamification.sql section 8 does
    svc.q(GRANTS)
    svc.q(f"""insert into public.journey_plans(id, title, official, completion_gems) values
      ('{HOUSE}','House Journey',true,20), ('{CREATOR}','Creator Journey',false,15), ('{THIRD}','Third Journey',true,0)""")
    for c in [svc] + clients: c.q('set role service_role')

    def member(n, name='Local Member'):
        p = uid(1000 + n)
        svc.q(f"insert into public.profiles values ('{p}', '{uid(5000 + n)}', '{name} {n}')")
        return p
    ledger = lambda p, table, action: count(svc, f"public.{table} where profile_id='{p}' and action_type='{action}'")

    # ── Each kind of Journey, two clients at the same moment, then three retries ────────────────
    for label, journey, gems in (('house', HOUSE, 20), ('creator', CREATOR, 15)):
        outcomes = set()
        for r in range(ROUNDS):
            p = member(r + (0 if journey == HOUSE else 100))
            res = together([lambda c=c: complete(c, p, journey) for c in clients[:2]])
            outcomes.add(tuple(sorted(res)))
            for _ in range(3): complete(clients[r % 4], p, journey)
            state = (count(svc, f"public.journey_completions where profile_id='{p}' and journey_id='{journey}'"),
                     ledger(p, 'zap_transactions', 'journey_finished'), ledger(p, 'gem_transactions', 'journey_reward'),
                     int(svc.q(f"select coalesce(sum(amount),0) from public.gem_transactions where profile_id='{p}'")))
            if state != (1, 1, 1, gems): raise AssertionError(f'{label} round {r}: {state}')
        ok(f'a {label} Journey completed by two clients and retried leaves one completion, one Zap purse and one Gem grant ({ROUNDS} rounds)',
           outcomes == {('already', 'fresh')}, outcomes)

    # ── Both kinds count toward the same season rank; the Certificate fires once on the third ────
    for r in range(ROUNDS):
        p = member(200 + r)
        together([lambda c=clients[0]: complete(c, p, HOUSE), lambda c=clients[1]: complete(c, p, CREATOR),
                  lambda c=clients[2]: complete(c, p, HOUSE), lambda c=clients[3]: complete(c, p, CREATOR)])
        finished = count(svc, f"public.journey_completions where profile_id='{p}' and season={SEASON}")
        if finished != 2 or ledger(p, 'zap_transactions', 'journey_finished') != 2: raise AssertionError(('both', r, finished))
        if ledger(p, 'gem_transactions', 'certificate_bonus') != 0: raise AssertionError(('early certificate', r))
        together([lambda c=c: complete(c, p, THIRD) for c in clients])
        complete(clients[0], p, THIRD); complete(clients[1], p, HOUSE)
        got = (count(svc, f"public.journey_completions where profile_id='{p}' and season={SEASON}"),
               ledger(p, 'zap_transactions', 'journey_finished'), ledger(p, 'gem_transactions', 'certificate_bonus'),
               count(svc, f"public.reward_grants where profile_id='{p}' and rule_key='certificate:{SEASON}'"))
        if got != (3, 3, 1, 1): raise AssertionError(('third', r, got))
    ok(f'a house and a creator Journey finished together count as two toward the season rank ({ROUNDS} rounds)', True)
    ok(f'four clients finishing the third Journey grant the season Certificate once ({ROUNDS} rounds)', True)

    # ── A completion that stopped after its record was written is finished by the retry, once ───
    p = member(300)
    complete(clients[0], p, CREATOR, die_after_record=True)
    ok('an interrupted completion has a record and no rewards yet',
       (ledger(p, 'zap_transactions', 'journey_finished'), ledger(p, 'gem_transactions', 'journey_reward')) == (0, 0))
    together([lambda c=c: complete(c, p, CREATOR) for c in clients])
    complete(clients[2], p, CREATOR)
    ok('four retries of an interrupted completion pay the Zap purse and the Gems exactly once',
       (ledger(p, 'zap_transactions', 'journey_finished'), ledger(p, 'gem_transactions', 'journey_reward')) == (1, 1))

    # ── The same Journey in a later season is a new completion; its own Gems are still once ever ─
    svc.q(f"insert into public.journey_completions(profile_id, journey_id, season) values ('{p}','{CREATOR}',{SEASON + 1})")
    ok('a later season records its own completion', count(svc, f"public.journey_completions where profile_id='{p}' and journey_id='{CREATOR}'") == 2)
    ok('the Journey’s own Gems cannot be claimed a second time', claim(svc, f'journey.finish.gems:{CREATOR}', p, 'gems', 15) is False)

    # ── One Expression Challenge, two modes at the same moment: one purse ───────────────────────
    CH = uid(40)
    svc.q(f"insert into public.season_challenges(id, season, slug, name, description, category, journey_id) values ('{CH}',{SEASON},'express','Expression','Share it','seasonal','{HOUSE}')")
    for r in range(ROUNDS):
        p = member(400 + r)
        if r % 2: svc.q(f"insert into public.challenge_progress(profile_id, challenge_id) values ('{p}','{CH}')")  # an open counter row
        paid = together([lambda: express(clients[0], p, CH, 'circle', HOUSE), lambda: express(clients[1], p, CH, 'online', HOUSE),
                         lambda: express(clients[2], p, CH, 'online', HOUSE), lambda: express(clients[3], p, CH, 'circle', HOUSE)])
        express(clients[0], p, CH, 'online', HOUSE)
        purses = ledger(p, 'zap_transactions', 'expression_challenge') + ledger(p, 'gem_transactions', 'expression_challenge')
        if purses != 1 or len([x for x in paid if x]) != 1: raise AssertionError(('expression', r, paid, purses))
        if count(svc, f"public.challenge_progress where profile_id='{p}' and completed_at is not null") != 1: raise AssertionError(('mark', r))
    ok(f'four submits of one Expression Challenge in two modes pay one purse ({ROUNDS} rounds)', True)
    svc.q(f"insert into public.challenge_progress(profile_id, challenge_id) values ('{p}','{CH}')", expect='23505')
    ok('a second progress row for the same member and challenge is refused (23505)', True)

    # ── A signed-in member cannot write their own completion or reward ──────────────────────────
    p = member(500); m = clients[3]
    m.q(f"reset role; select set_config('request.jwt.claim.sub', '{uid(5500)}', false); set role authenticated")
    m.q(f"insert into public.journey_completions(profile_id, journey_id, season) values ('{p}','{HOUSE}',{SEASON})", expect='42501')
    m.q(f"insert into public.reward_grants(rule_key, profile_id, reward_kind, amount) values ('journey.finish.gems:{HOUSE}','{p}','gems',20)", expect='42501')
    m.q(f"select public.claim_season_certificate('{p}', {SEASON})", expect='42501')
    m.q(f"select public.award_zaps_atomic('{p}', 'journey_finished', 75, null, '{{}}'::jsonb)", expect='42501')
    ok('a signed-in member is refused a completion, a reward claim, the Certificate and a Zap award (42501)', True)
    svc.q(f"insert into public.journey_completions(profile_id, journey_id, season) values ('{p}','{HOUSE}',{SEASON})")
    ok('a member reads their own completion and nobody else’s', (count(m, 'public.journey_completions'), count(svc, 'public.journey_completions') > 1) == (1, True))

print(f'{passed} checks passed on real PostgreSQL')
