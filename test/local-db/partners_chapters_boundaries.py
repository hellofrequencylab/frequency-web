"""Partners and Chapters on a real, disposable PostgreSQL. No network, no shared database.

Independent owners approve and revoke shared listings; a Network owner, its central admins and its
chapter leaders keep to their own Spaces. Every rule under test is the repo's own migration. Only the
neighbouring tables are stand-ins. Section 1 records the refusal a Network met before 20270404040200.

Run:  PGFIX_DIR=/path/to/path-b/bin python3 test/local-db/partners_chapters_boundaries.py
"""
import os, re, sys, threading, time
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, os.environ.get('PGFIX_DIR', ''))
try:
    import pgfix
except ImportError:
    sys.exit('PGFIX_DIR must name the folder holding pgfix.py (the disposable Postgres helper).')
MIG = ROOT / 'supabase/migrations'
def src(v): return next(MIG.glob(v + '*.sql')).read_text()
def fn(v, name):
    m = re.search(r'create or replace function public\.' + name + r'\s*\(.*?as (\$\w*\$).*?\1;', src(v), re.I | re.S); assert m, (v, name); return m.group(0)
def uid(k, n): return f'{k}0000000-0000-4000-8000-{n:012d}'
HUB_OWNER, PARTNER_OWNER, NET_OWNER, NORTH_LEAD, STAFFER = (uid('b', i) for i in range(1, 6))
HUB, MEMBER_SPACE, PARTNER, OTHER_HUB, NET, NORTH, SOUTH = (uid('c', i) for i in range(1, 8))
J = {k: uid('d', i) for i, k in enumerate(['hub', 'member', 'partner', 'net', 'north', 'late'], 1)}
passed = 0
def check(label, got, want):
    global passed
    assert got == want, f'{label}: got {got!r}, wanted {want!r}'
    passed += 1; print('  ok ', label)

with pgfix.database() as db:
    a, b = db.client(), db.client()
    a.q("""create table profiles(id uuid primary key, auth_user_id uuid);
      create table spaces(id uuid primary key, slug text, type text not null default 'business', status text not null default 'active', visibility text default 'network',
        plan text, preferences jsonb not null default '{}', parent_id uuid references spaces(id), owner_profile_id uuid references profiles(id), collective_space_change_until timestamptz, collective_space_change_target int);
      create table space_members(space_id uuid, profile_id uuid, role text, status text, primary key(space_id, profile_id));
      create table space_subscription_items(space_id uuid, item_key text, status text, quantity int);
      create table events(id uuid primary key);
      create table journey_plans(id uuid primary key, slug text, title text, visibility text default 'public', status text default 'approved', space_id uuid references spaces(id));
      create table circles(id uuid primary key, name text, status text default 'active', unlisted boolean, is_space_primary boolean default false, space_id uuid references spaces(id));
      grant usage on schema public, auth to anon, authenticated, service_role; alter role service_role bypassrls;
      grant all on all tables in schema public to anon, authenticated, service_role;
      alter default privileges in schema public grant all on tables to anon, authenticated, service_role;""")
    a.q(src('20270346006800')); a.q(src('20270346009200')); a.q(src('20270346010000')); a.q(src('20270346009300'))
    a.q(fn('20270346022500', 'set_collective_member_space')); a.q(fn('20270346029600', 'validate_collective_cross_listing')); a.q(fn('20270346029600', 'read_collective_cross_listings'))
    a.q(src('20270401091000'))
    a.q("""create or replace function public.get_my_profile_id() returns uuid language sql stable as $$ select nullif(current_setting('app.me', true),'')::uuid $$;
      create or replace function public.get_my_web_role() returns text language sql stable as $$ select 'none' $$;
      alter table space_members enable row level security;""")
    a.q(src('20260818000000')); a.q(src('20260902000000')); a.q(src('20270346011200'))
    a.q('insert into profiles(id) values ' + ','.join(f"('{p}')" for p in (HUB_OWNER, PARTNER_OWNER, NET_OWNER, NORTH_LEAD, STAFFER)))
    for sid, plan, owner, parent in ((HUB, 'collective', HUB_OWNER, None), (MEMBER_SPACE, 'free', HUB_OWNER, HUB), (PARTNER, 'business', PARTNER_OWNER, None),
                                     (OTHER_HUB, 'collective', NORTH_LEAD, None), (NET, 'network', NET_OWNER, None), (NORTH, 'free', NET_OWNER, None), (SOUTH, 'free', NET_OWNER, None)):
        a.q(f"insert into spaces(id,plan,owner_profile_id,parent_id) values('{sid}','{plan}','{owner}',{'null' if not parent else chr(39) + parent + chr(39)})")
    for k, s in (('hub', HUB), ('member', MEMBER_SPACE), ('partner', PARTNER), ('net', NET), ('north', NORTH), ('late', PARTNER)):
        a.q(f"insert into journey_plans(id,slug,title,space_id) values('{J[k]}','{k}','{k}','{s}')")
    for c in (a, b): c.q('set role service_role')  # every statement below arrives as the app's own client sends it

    def ask(c, j, source, target, by, expect=None):
        return c.q(f"insert into collective_cross_listings(journey_id,source_space_id,space_id,requested_by) values('{J[j]}','{source}','{target}','{by}') returning id", expect)
    def accept(c, row, by, expect=None): return c.q(f"update collective_cross_listings set status='accepted', responded_by='{by}', responded_at=now() where id='{row}' and status='pending' returning id", expect)
    def shown(target): return sorted(r[0] for r in a.rows(f"select subject->>'slug' from read_collective_cross_listings('journey','{target}')"))
    def state(row): return a.q(f"select status from collective_cross_listings where id='{row}'")
    def invite(hub, by): return a.q(f"insert into collective_partners(hub_space_id,partner_space_id,invited_by) values('{hub}','{PARTNER}','{by}') returning id")
    def join(p, by, expect=None): return a.q(f"update collective_partners set status='accepted', responded_by='{by}' where id='{p}' and status='pending' returning id", expect)
    def attach(child, on='true', owner=NET_OWNER, expect=None): return a.q(f"select set_collective_member_space('{NET}','{child}','{owner}',{on})", expect)

    print('1. before')
    attach(NORTH)
    ask(a, 'north', NORTH, NET, NET_OWNER, 'P0001'); check('a chapter could not list on its own Network', True, True)
    a.q('reset role'); a.q(src('20270404040200')); a.q(src('20270404040200')); a.q('set role service_role')

    print('2. independent owners')
    ask(a, 'partner', PARTNER, HUB, PARTNER_OWNER, 'P0001'); check('a Space outside any Collective cannot ask', True, True)
    p = invite(HUB, HUB_OWNER)
    join(p, HUB_OWNER, 'P0001'); check('the hub owner cannot accept for the partner', True, True)
    join(p, PARTNER_OWNER)
    r1 = ask(a, 'partner', PARTNER, HUB, PARTNER_OWNER)
    check('asking shows nothing', shown(HUB), [])
    accept(a, r1, PARTNER_OWNER, 'P0001'); check('the asking owner cannot approve their own request', state(r1), 'pending')
    accept(a, r1, HUB_OWNER); check('approved by the receiving owner, it shows', shown(HUB), ['partner'])
    r2 = ask(a, 'hub', HUB, PARTNER, HUB_OWNER); accept(a, r2, PARTNER_OWNER)
    r3 = ask(a, 'partner', PARTNER, MEMBER_SPACE, PARTNER_OWNER); accept(a, r3, HUB_OWNER)
    check('and across to the hub\'s own member Space', (shown(PARTNER), shown(MEMBER_SPACE)), (['hub'], ['partner']))
    a.q(f"update journey_plans set visibility='private' where id='{J['partner']}'"); check('a Journey made private leaves every listing at once', (shown(HUB), shown(MEMBER_SPACE)), ([], []))
    a.q(f"update journey_plans set visibility='public' where id='{J['partner']}'")
    for role in ('anon', 'authenticated'):
        b.q('reset role'); b.q('set role ' + role)
        b.q('select * from collective_cross_listings', '42501'); b.q('select * from collective_partners', '42501'); b.q(f"select * from read_collective_cross_listings('journey','{HUB}')", '42501')
        check(f'{role} reads neither agreement nor the listing function', True, True)
    b.q('reset role'); b.q('set role service_role')

    print('3. the partnership ends, while an approval is on its way')
    r4 = ask(a, 'late', PARTNER, HUB, PARTNER_OWNER)
    a.q('begin'); a.q(f"update collective_partners set status='revoked', responded_by='{PARTNER_OWNER}' where id='{p}'")
    out = {}
    def late():
        try: out['v'] = accept(b, r4, HUB_OWNER)
        except AssertionError as e: out['e'] = str(e)
    t = threading.Thread(target=late); t.start(); time.sleep(0.4); assert t.is_alive(), 'the approval did not wait'
    a.q('commit'); t.join()
    check('the approval finds nothing to approve, and nobody deadlocks', (out.get('e'), out.get('v'), state(r4)), (None, None, 'revoked'))
    check('every listing between them is closed', [state(r) for r in (r1, r2, r3)], ['revoked'] * 3)
    p2 = invite(OTHER_HUB, NORTH_LEAD); join(p2, PARTNER_OWNER)
    check('joining another Collective revives none of it', (shown(HUB), shown(MEMBER_SPACE)), ([], []))
    r5 = ask(a, 'late', PARTNER, HUB, PARTNER_OWNER); accept(a, r5, HUB_OWNER)
    a.q(f"update spaces set owner_profile_id='{STAFFER}' where id='{PARTNER}'")
    check('a change of owner ends the partnership and the listings', (a.q(f"select status from collective_partners where id='{p2}'"), state(r5)), ('revoked', 'revoked'))

    print('4. Network and chapters')
    attach(SOUTH)
    r6 = ask(a, 'north', NORTH, NET, NET_OWNER); accept(a, r6, NET_OWNER); check('a chapter now lists on its Network', shown(NET), ['north'])
    attach(PARTNER, expect='P0001'); check('another owner\'s Space cannot be made a chapter', a.q(f"select parent_id from spaces where id='{PARTNER}'"), None)
    a.q(f"select set_collective_member_space('{NORTH}','{SOUTH}','{NET_OWNER}',true)", 'P0001'); check('a chapter cannot take a sibling as its own', a.q(f"select parent_id from spaces where id='{SOUTH}'"), NET)
    a.q(f"select set_collective_member_space('{NET}','{SOUTH}','{NORTH_LEAD}',false)", 'P0001'); check('a chapter leader cannot detach a sibling', a.q(f"select parent_id from spaces where id='{SOUTH}'"), NET)
    a.q(f"insert into space_members values('{NORTH}','{NORTH_LEAD}','admin','active'),('{SOUTH}','{STAFFER}','admin','active')")
    b.q('reset role'); b.q('set role authenticated')
    def reach(who):
        b.q(f"set app.me='{who}'")
        return ''.join(b.q(f"select public.can_write_space_content('{sid}') and public.is_space_admin('{sid}')") for sid in (NET, NORTH, SOUTH))
    check('each leader edits their own chapter, never the sibling or the Network; the owner edits all', (reach(NORTH_LEAD), reach(STAFFER), reach(NET_OWNER)), ('ftf', 'fft', 'ttt'))
    b.q(f"set app.me='{NORTH_LEAD}'"); check('a leader reads their own roster and not the sibling roster', b.q('select string_agg(distinct space_id::text, \',\') from space_members'), NORTH)
    b.q(f"select set_space_preferences('{SOUTH}','{{}}')", '42501'); check('a signed-in leader cannot call the settings writer directly', True, True)
    a.q(f"update space_members set role='viewer' where space_id='{NORTH}' and profile_id='{NORTH_LEAD}'"); a.q(f"insert into space_members values('{NORTH}','{HUB_OWNER}','admin','active')")
    check('reassigning the leader moves the reach at once', (reach(NORTH_LEAD), reach(HUB_OWNER)), ('fff', 'ftf'))
    b.q('reset role'); b.q('set role service_role')
    prefs = lambda sid, blurb: a.q(f"select set_space_preferences('{sid}', '{{\"siteFooter\":{{\"blurb\":\"{blurb}\"}}}}')")
    prefs(NORTH, 'North only'); prefs(NET, 'First'); prefs(NET, 'Second')
    check('a Network update leaves a local override, and the sibling still has none of its own', [r[0] for r in a.rows(f"select preferences->'siteFooter'->>'blurb' from spaces where id in ('{NET}','{NORTH}','{SOUTH}') order by id")], ['Second', 'North only', None])
    name = lambda parent, who, by, expect=None: a.q(f"select add_network_central_admin('{parent}','{who}','{by}')", expect)
    name(NET, STAFFER, NORTH_LEAD, 'P0001'); name(NORTH, STAFFER, NET_OWNER, 'P0001'); check('only the owner names a central admin, and only on the Network', a.q('select count(*) from network_central_admins'), '0')
    name(NET, STAFFER, NET_OWNER); name(NET, STAFFER, NET_OWNER); check('naming twice leaves one', a.q('select count(*) from network_central_admins'), '1')
    ev = uid('e', 1); a.q(f"insert into events values('{ev}')"); a.q(f"insert into network_event_approvals values('{NET}','{ev}','{NORTH}','approved','{STAFFER}')")
    attach(NORTH, 'false')
    check('a chapter that leaves loses its listing and its approved events, its sibling keeps its place',
          (state(r6), a.q('select count(*) from network_event_approvals'), a.q(f"select parent_id from spaces where id='{SOUTH}'")), ('revoked', '0', NET))
    a.q(f"update spaces set owner_profile_id='{HUB_OWNER}' where id='{NET}'"); check('a sold Network keeps none of the old owner\'s central admins', a.q('select count(*) from network_central_admins'), '0')
print(f'{passed} checks passed on real PostgreSQL')
