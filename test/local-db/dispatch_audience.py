"""Who can read a Dispatch and its comments through the API, on a disposable PostgreSQL.

No network, no shared database. The tables carry the live column names (lib/database.types.ts) and the two
policies they were created with. Section 1 records the defect, section 2 applies 20270404120000 twice.

Run:  PGFIX_DIR=/path/to/path-b/bin python3 test/local-db/dispatch_audience.py
"""
import os, sys
from pathlib import Path
sys.path.insert(0, os.environ['PGFIX_DIR'])
import pgfix

ROOT = Path(__file__).resolve().parents[2]
P = {n: f'00000000-0000-0000-0000-00000000000{i}' for i, n in enumerate(('host', 'member'), 1)}
passed = 0
def check(label, got, want):
    global passed
    assert got == want, f'{label}: got {got!r}, wanted {want!r}'
    passed += 1; print('  ok ', label)

def titles(c, who, sql="select string_agg(title, ',' order by title) from dispatches"):
    c.q('begin'); c.q('set local role authenticated'); c.q(f"set local request.jwt.claim.sub = '{P[who]}'")
    try: return c.q(sql)
    finally: c.q('rollback')
COMMENTS = "select string_agg(body, ',' order by body) from dispatch_comments"

with pgfix.database() as db:
    a = db.client()
    a.q("""create table profiles(id uuid primary key, auth_user_id uuid);
      create table dispatches(id uuid primary key default gen_random_uuid(), author_id uuid, title text, audience_scope text, audience_id uuid,
        dispatch_type text, status text, hidden_at timestamptz);
      create table dispatch_comments(id uuid primary key default gen_random_uuid(), dispatch_id uuid, author_id uuid, body text);
      alter table dispatches enable row level security; alter table dispatch_comments enable row level security; alter table profiles enable row level security;
      create policy p on profiles for select to authenticated using (true);
      create policy "Anyone authenticated can read published dispatches" on dispatches for select to authenticated using (status = 'published');
      create policy "Authenticated users can read dispatch comments" on dispatch_comments for select to authenticated using (true);
      grant usage on schema public, auth to authenticated, anon; grant select on profiles, dispatches, dispatch_comments to authenticated, anon""")
    for i in P.values(): a.q(f"insert into profiles values('{i}','{i}')")
    for title, scope, kind, status, hidden in (('news', 'global', 'post', 'published', 'null'), ('private event', 'global', 'event', 'published', 'null'),
            ('space', 'space', 'post', 'published', 'null'), ('taken down', 'global', 'post', 'published', 'now()'), ('draft', 'global', 'post', 'draft', 'null')):
        a.q(f"with d as (insert into dispatches(author_id,title,audience_scope,dispatch_type,status,hidden_at) values('{P['host']}','{title}','{scope}','{kind}','{status}',{hidden}) returning id) "
            f"insert into dispatch_comments(dispatch_id,author_id,body) select id,'{P['host']}','on {title}' from d")
    print('1. BEFORE 20270404120000')
    check('DEFECT any member reads a private event update and a Space Dispatch', titles(a, 'member'), 'news,private event,space,taken down')
    print('2. AFTER, applied twice')
    for _ in range(2): db.migration(a, 'a_dispatch_reaches_its_own_audience', ROOT)
    check('a member reads only what was sent to everyone', titles(a, 'member'), 'news')
    check('and only the comments on it', titles(a, 'member', COMMENTS), 'on news')
    check('the author still reads all of their own', titles(a, 'host'), 'draft,news,private event,space,taken down')
    a.q('begin'); a.q('set local role anon')
    check('signed out: nothing', a.q('select count(*) from dispatches'), '0'); a.q('rollback')
print(f'{passed} checks passed on real PostgreSQL')
