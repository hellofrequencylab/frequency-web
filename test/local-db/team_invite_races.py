"""Team invitations, role changes and removal on a real, disposable PostgreSQL. No network, no shared database.

accept_space_team_invite is the repo's own (20270401090400). Tables are minimal stand-ins. Every race is
two or more separate sessions released together, repeated.

Run:  PGFIX_DIR=/path/to/path-b/bin python3 test/local-db/team_invite_races.py
"""
import json, os, sys, threading
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, os.environ.get('PGFIX_DIR', ''))
try:
    import pgfix
except ImportError:
    sys.exit('PGFIX_DIR must name the folder holding pgfix.py (the disposable Postgres helper).')

passed = 0
def check(label, got, want):
    global passed
    assert got == want, f'{label}: got {got!r}, wanted {want!r}'
    passed += 1; print('  ok ', label)

def uid(kind, n): return f'{kind}0000000-0000-4000-8000-{n:012d}'
SPACE, OWNER, ADMIN, ANA, BO = uid('c', 1), *(uid('b', n) for n in range(1, 5))
ROUNDS = 25
SCHEMA = """
create table spaces(id uuid primary key, owner_profile_id uuid, parent_id uuid, plan text, type text default 'business', status text default 'active');
create table profiles(id uuid primary key, auth_user_id uuid, is_active boolean default true);
create table space_members(id uuid primary key default gen_random_uuid(), space_id uuid, profile_id uuid, role text, status text, invited_by uuid, unique(space_id, profile_id));
create table space_invites(id uuid primary key default gen_random_uuid(), space_id uuid, email text, role text, token text unique, status text default 'pending', invited_by uuid, expires_at timestamptz, accepted_at timestamptz);
create table network_central_admins(parent_space_id uuid, profile_id uuid);
"""

def reset(a, *seats):
    a.q('delete from space_members; delete from space_invites')
    a.q(f"insert into space_members(space_id,profile_id,role,status) values('{SPACE}','{ADMIN}','admin','active')")
    for who, role, status in seats:
        a.q(f"insert into space_members(space_id,profile_id,role,status) values('{SPACE}','{who}','{role}','{status}')")

def mail(who): return f"{'ana' if who == ANA else 'bo'}@example.test"
def invite(a, who, role='editor', by=ADMIN, days=14):
    return a.q(f"insert into space_invites(space_id,email,role,token,invited_by,expires_at) values('{SPACE}','{mail(who)}','{role}',gen_random_uuid()::text,'{by}',now()+interval '{days} days') returning id")

def accept(a, iid, who, limit=None, role=None, email=None):
    """What the app sends: the seat it saw, and the role it worked out from the invite."""
    token, asked = a.rows(f"select token, role from space_invites where id='{iid}'")[0]
    seat = a.rows(f"select id, role, status from space_members where space_id='{SPACE}' and profile_id='{who}'")
    seen = json.dumps(dict(zip(('id', 'role', 'status'), seat[0]))) if seat else None
    return (f"select accept_space_team_invite('{SPACE}','{iid}','{token}','{who}','{who}','{email or mail(who)}',"
            f"{'null' if seen is None else repr(seen)}::jsonb,'{role or asked}',{'null' if limit is None else limit})")

def race(clients, sqls):
    out = [None] * len(sqls); gate = threading.Barrier(len(sqls))
    def run(i):
        try: gate.wait(); out[i] = clients[i].q(sqls[i])
        except BaseException as e: out[i] = e
    ts = [threading.Thread(target=run, args=(i,)) for i in range(len(sqls))]
    for t in ts: t.start()
    for t in ts: t.join()
    for o in out:
        if isinstance(o, BaseException): raise o
    return out

def seat(a, who):
    r = a.rows(f"select role, status from space_members where profile_id='{who}'")
    return r[0] if r else None
def state(a, iid): return a.q(f"select status from space_invites where id='{iid}'")

with pgfix.database() as db:
    a = db.client(); a.q(SCHEMA)
    db.migration(a, 'accept_space_team_invite', ROOT); db.migration(a, 'accept_space_team_invite', ROOT)
    a.q(f"insert into spaces(id,owner_profile_id,plan) values('{SPACE}','{OWNER}','business')")
    for p in (OWNER, ADMIN, ANA, BO): a.q(f"insert into profiles(id,auth_user_id) values('{p}','{p}')")
    cs = [db.client() for _ in range(4)]

    print('1. Races')
    for _ in range(ROUNDS):
        reset(a); i = invite(a, ANA); out = race(cs, [accept(a, i, ANA)] * 4)
        assert sorted(out) == ['accepted'] + ['unavailable'] * 3 and seat(a, ANA) == ('editor', 'active'), out
    check('one link opened in four tabs seats one person once', True, True)
    for _ in range(ROUNDS):
        reset(a); i, j = invite(a, ANA), invite(a, BO)
        out = race(cs, [accept(a, i, ANA, 2), accept(a, j, BO, 2)])
        assert sorted(out) == ['accepted', 'full'], out
        assert a.q("select count(*) from space_members") == '2'
    check('two people racing for the last seat: one is seated, the other keeps a live link', True, True)
    for _ in range(ROUNDS):
        reset(a, (ANA, 'viewer', 'active')); i = invite(a, ANA, 'admin')
        out = race(cs, [accept(a, i, ANA), f"delete from space_members where profile_id='{ANA}' returning 'gone'"])
        assert (out[0], seat(a, ANA)) in [('accepted', None), ('stale', None)], (out, seat(a, ANA))
    check('an upgrade racing a removal never brings the person back', True, True)
    for _ in range(ROUNDS):
        reset(a, (ANA, 'viewer', 'active')); i = invite(a, ANA, 'admin')
        race(cs, [accept(a, i, ANA), f"update space_members set status='suspended' where profile_id='{ANA}'"])
        got = seat(a, ANA)
        assert got[1] == 'suspended', got
    check('an upgrade racing a suspension always ends suspended', True, True)
    for _ in range(ROUNDS):
        reset(a); i = invite(a, ANA)
        out = race(cs, [accept(a, i, ANA), f"update space_invites set status='revoked' where id='{i}' and status='pending' returning 'revoked'"])
        assert (out[0], out[1]) in [('accepted', None), ('unavailable', 'revoked')], out
        assert (seat(a, ANA) is None) == (out[0] != 'accepted')
    check('accepting while it is withdrawn: one side wins, never both', True, True)

    print('2. After a change')
    reset(a); i = invite(a, ANA); old = accept(a, i, ANA); a.q(old)
    a.q(f"delete from space_members where profile_id='{ANA}'")
    check('a used link does not return a removed teammate', (a.q(old), seat(a, ANA)), ('unavailable', None))
    reset(a, (ANA, 'admin', 'active')); i = invite(a, ANA, 'admin'); tab = accept(a, i, ANA)
    a.q(f"update space_members set role='viewer' where profile_id='{ANA}'")
    check('a tab opened before a demotion cannot restore the old role', (a.q(tab), seat(a, ANA), state(a, i)), ('stale', ('viewer', 'active'), 'revoked'))
    reset(a, (ANA, 'editor', 'suspended')); i = invite(a, ANA)
    check('a suspended teammate cannot let themselves back in', (a.q(accept(a, i, ANA)), seat(a, ANA)), ('denied', ('editor', 'suspended')))
    reset(a); i = invite(a, ANA); tab = accept(a, i, ANA); a.q(f"update space_members set role='editor' where profile_id='{ADMIN}'")
    check('a link from someone who no longer manages the team stops working', (a.q(tab), seat(a, ANA)), ('denied', None))
    reset(a); i = invite(a, ANA)
    check('a link forwarded to another person does not seat them', (a.q(accept(a, i, BO)), seat(a, BO), state(a, i)), ('unavailable', None, 'pending'))
    i = invite(a, BO, days=-1)
    check('an expired link is refused', a.q(accept(a, i, BO)), 'unavailable')
    reset(a, (BO, 'editor', 'active')); i = invite(a, ANA, 'viewer')
    check('a Collaborator needs no team seat', a.q(accept(a, i, ANA, 2)), 'accepted')
    a.q(f"update spaces set status='suspended'"); i = invite(a, BO)
    check('a closed Space seats nobody', a.q(accept(a, i, BO)), 'unavailable')
    check('only the server may call it', a.q("select has_function_privilege('authenticated','accept_space_team_invite(uuid,uuid,text,uuid,uuid,text,jsonb,text,integer)','execute')"), 'f')
print(f'{passed} checks passed')
