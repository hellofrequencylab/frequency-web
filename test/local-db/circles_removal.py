"""Circle removal on a real, disposable PostgreSQL. No network, no shared database.

Tables are minimal stand-ins. The policies, helper functions and triggers under test are the repo's
own SQL: whole migration files where they load on the stand-ins, otherwise the named statement cut
from the file at run time. Section 1 records the behaviour BEFORE the proposed migration, so each
fix has a failing case in front of it. Section 2 applies the proposal, twice, and asserts the rule.

Run:  PGFIX_DIR=/path/to/path-b/bin python3 test/local-db/circles_removal.py
"""
import os, re, sys, json, threading, time
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, os.environ.get('PGFIX_DIR', ''))
try:
    import pgfix
except ImportError:
    sys.exit('PGFIX_DIR must name the folder holding pgfix.py (the disposable Postgres helper).')

MIG = ROOT / 'supabase/migrations'
def src(version): return next(MIG.glob(version + '*.sql')).read_text()
def fn(version, name):
    """One CREATE OR REPLACE FUNCTION statement, verbatim."""
    m = re.search(r'create or replace function (?:public\.|private\.)?' + name + r'\s*\(.*?as (\$\w*\$).*?\1;', src(version), re.I | re.S)
    assert m, (version, name); return m.group(0)
def policy(version, name):
    m = re.search(r'create policy "?' + re.escape(name) + r'"?\s.*?;\s*\n', src(version), re.I | re.S)
    assert m, (version, name); return m.group(0)

def without_demo(a):
    """The live posts table and feed readers have no is_demo since 20270347200000: run its own rewrite, then drop it."""
    s = src('20270347200000')
    a.q('begin;' + s[s.index('create temporary table _demo_edits'):s.index('$demo$;') + 7] + 'alter table public.posts drop column if exists is_demo; commit')

def uid(kind, n): return f'{kind}0000000-0000-4000-8000-{n:012d}'
PEOPLE = dict(host=1, member=2, removed=3, outsider=4, seat=5, payer=6, owner=7, staff=8, late=9, cohost=10)
P = {k: uid('b', n) for k, n in PEOPLE.items()}
A = {k: uid('a', n) for k, n in PEOPLE.items()}
SPACE, SPACE2, ROOTSP = uid('c', 1), uid('c', 2), uid('c', 9)
C = {k: uid('e', i) for i, k in enumerate(['friends', 'other', 'seats', 'paid', 'open', 'tier'], 1)}
passed = 0
def check(label, got, want):
    global passed
    assert got == want, f'{label}: got {got!r}, wanted {want!r}'
    passed += 1; print('  ok ', label)

SCHEMA = """
create type community_role as enum ('member','crew','host','guide','mentor');
create type membership_status as enum ('active','pending','inactive');
create type post_visibility as enum ('public','group','cluster','region');
create type post_type as enum ('feed','note','announcement','poll','ask','system','space_update');
create table profiles(id uuid primary key, auth_user_id uuid unique, community_role community_role not null default 'member', web_role text default 'none', nexus_region_id uuid);
create table spaces(id uuid primary key, slug text, type text not null default 'business', status text not null default 'active', visibility text, owner_profile_id uuid references profiles(id));
create table space_members(space_id uuid, profile_id uuid, role text, status text);
create table space_memberships(id uuid primary key default gen_random_uuid(), space_id uuid, member_profile_id uuid, status text);
create table space_follows(space_id uuid, follower_profile_id uuid);
create table space_membership_tiers(id uuid primary key, space_id uuid, circle_id uuid);
create table topical_channels(id uuid primary key);
create table circles(id uuid primary key, name text, slug text, status text not null default 'active', space_id uuid references spaces(id), host_id uuid references profiles(id), hub_id uuid, topical_channel_id uuid, is_space_primary boolean default false, member_count int not null default 0, member_cap int default 20, unlisted boolean not null default false, access text not null default 'open');
create table circle_channels(circle_id uuid, topical_channel_id uuid);
create table memberships(id uuid primary key default gen_random_uuid(), profile_id uuid not null references profiles(id) on delete cascade, circle_id uuid not null references circles(id) on delete cascade, volunteer_role community_role, status membership_status not null default 'active', joined_at timestamptz default now(), granted_by_tier_id uuid, unique(profile_id, circle_id));
create table crew_completions(id uuid primary key);
create table invite_links(id uuid primary key default gen_random_uuid(), token text unique, circle_id uuid, created_by uuid, max_uses int default 0, used_count int default 0, is_active boolean not null default true);
create table posts(id uuid primary key default gen_random_uuid(), author_id uuid, body text, scope_id uuid, scope_space_id uuid, parent_id uuid, visibility post_visibility not null default 'public', post_type post_type not null default 'feed');
create table post_reactions(id uuid primary key default gen_random_uuid(), post_id uuid, profile_id uuid, reaction_type text, unique(post_id, profile_id, reaction_type));
create table space_wall_settings(space_id uuid primary key, read_access text, post_access text, followers_interact boolean);
create table events(id uuid primary key, slug text, status text not null default 'published', visibility text not null default 'circle_only', scope_type text, scope_id uuid, host_id uuid, posted_by_profile_id uuid, starts_at timestamptz, is_cancelled boolean default false, join_mode text default 'rsvp', price_cents int, rsvp_requires_approval boolean not null default false);
create table event_ticket_types(id uuid, event_id uuid, active boolean);
create table event_cohosts(event_id uuid, profile_id uuid, status text);
create table event_rsvps(id uuid primary key default gen_random_uuid(), event_id uuid, profile_id uuid, status text, plus_ones int not null default 0, approval_status text not null default 'none', attended_at timestamptz, attended_by uuid, guest_email text, guest_name text, guest_claimed_by uuid, guest_claimed_at timestamptz, seat_token_hash text, from_ticket_id uuid, unique(event_id, profile_id));
create table rooms(id uuid primary key, name text, visibility text, scope_id uuid, member_count int not null default 0);
create table room_members(room_id uuid references rooms(id) on delete cascade, profile_id uuid, is_admin boolean default false, primary key(room_id, profile_id));
create table room_messages(id uuid primary key default gen_random_uuid(), room_id uuid, author_id uuid, body text);
create schema private;
grant usage on schema public, private, auth to anon, authenticated, service_role;
create function get_my_hub_ids() returns uuid[] language sql stable as $$ select '{}'::uuid[] $$;
create function get_my_tuned_channel_ids() returns uuid[] language sql stable as $$ select '{}'::uuid[] $$;
"""
HELPERS = ['get_my_profile_id', 'get_my_role', 'get_my_region_id', 'get_my_web_role', 'get_my_circle_ids',
           'is_space_member', 'can_write_space_content', 'am_room_member', 'get_my_hub_ids', 'get_my_tuned_channel_ids']

def build(db):
    a = db.client(); a.q(SCHEMA)
    for v, names in {'20240101000001': ['get_my_profile_id', 'get_my_role', 'get_my_region_id'],
                     '20260613000050': ['get_my_web_role'], '20240102000000': ['get_my_circle_ids'],
                     '20260818000000': ['is_space_member'], '20260902000000': ['can_write_space_content'],
                     '20240130000000': ['am_room_member']}.items():
        for n in names: a.q(fn(v, n))
    # What 20270101000000 does to these helpers: move them to `private`, repoint and pin search_path.
    for n in HELPERS:
        sig = a.q(f"select oid::regprocedure::text from pg_proc where proname='{n}'")
        a.q(f'alter function {sig} set schema private')
    a.q('set check_function_bodies = off')
    a.q("""do $$ declare f record; d text; begin for f in select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' loop
      d := pg_get_functiondef(f.oid); d := regexp_replace(d, 'public\\.(get_my_\\w+|is_space_member)\\(', 'private.\\1(', 'g'); execute d;
      execute format('alter function %s set search_path = public, private, pg_temp', f.oid::regprocedure);
      execute format('grant execute on function %s to anon, authenticated, service_role', f.oid::regprocedure); end loop; end $$""")
    a.q('set check_function_bodies = on')
    for t in 'circles memberships posts post_reactions events event_rsvps rooms room_members room_messages spaces'.split():
        a.q(f'alter table {t} enable row level security')
    a.q('grant select, insert, update, delete on all tables in schema public to authenticated, service_role; grant select on all tables in schema public to anon; alter role service_role bypassrls')
    a.q(fn('20270227000000', 'can_enter_circle')); a.q(fn('20270227000000', 'can_see_circle'))
    db.migration(a, 'circle_space_paid_members', ROOT)
    a.q('create policy "circles: authenticated read non-archived" on circles for select using (true)')  # the permissive base the wall must survive
    a.q(policy('20270227000000', 'circles_access_restrictive'))
    a.q('create function private.space_can_sell(uuid) returns boolean language sql as $$ select true $$')
    v = '20260612060000'
    a.q('set search_path = public, private'); a.q(policy(v, 'memberships: read in same circle or host sees their circle')); a.q('reset search_path')
    a.q(src('20270345000500'))
    a.q(src('20270345007700'))
    for n in ['can_read_space_wall', 'can_post_space_wall', 'can_moderate_space_wall']: a.q(fn('20270346028800', n))
    a.q('drop policy if exists "posts: read by visibility (crew+ or public)" on posts')
    a.q(policy('20270346028800', 'posts: read by visibility (crew+ or public)'))
    a.q(src('20270346030000'))
    a.q('create policy "post_reactions: read" on post_reactions for select using (true)')
    for n in ['insert own', 'update own', 'delete own']: a.q(policy('20270303000000', f'event_rsvps: crew+ {n}'))
    a.q('create policy "event_rsvps: read own" on event_rsvps for select using (profile_id = private.get_my_profile_id())')
    a.q(src('20270346009400'))
    a.q('create trigger trg_a_event_rsvps_member_write_guard before insert or update on event_rsvps for each row execute function guard_event_rsvp_member_write()')
    a.q(src('20270346190000'))
    for n in ['rooms_read_public_or_member', 'room_messages_read_members', 'room_members_read']: a.q(policy('20270334000000', n))
    a.q(fn('20240130000000', 'rooms_maintain_member_count'))
    a.q('create trigger trg_room_members_count after insert or delete on room_members for each row execute function rooms_maintain_member_count()')
    return a

EV = {k: uid('d', i) for i, k in enumerate(['private', 'public', 'other', 'past', 'ticket', 'repeat2'], 1)}
ROOM, ROOM2 = uid('9', 1), uid('9', 2)
POST = {k: uid('f', i) for i, k in enumerate(['group', 'other', 'public'], 1)}
TIER = uid('7', 1)
def seed(a):
    a.q('set role service_role')  # a trusted writer, as the RSVP guards define it
    for k in PEOPLE:
        a.q(f"insert into profiles(id,auth_user_id,web_role) values('{P[k]}','{A[k]}','{'janitor' if k=='staff' else 'none'}')")
    a.q(f"insert into spaces(id,slug,type,owner_profile_id) values('{ROOTSP}','root','root',null),('{SPACE}','sample-studio','business','{P['owner']}'),('{SPACE2}','second-studio','business','{P['owner']}')")
    a.q(f"insert into space_members values('{SPACE}','{P['seat']}','viewer','active')")
    a.q(f"insert into space_memberships(space_id,member_profile_id,status) values('{SPACE}','{P['payer']}','active')")
    for k, sp, acc in [('friends', ROOTSP, 'circle_members'), ('other', ROOTSP, 'invite'), ('seats', SPACE, 'space_members'),
                       ('paid', SPACE, 'space_paid_members'), ('open', ROOTSP, 'open'), ('tier', SPACE2, 'tier')]:
        a.q(f"insert into circles(id,name,slug,space_id,host_id,access) values('{C[k]}','{k}','{k}','{sp}','{P['host']}','{acc}')")
    for who, k in [('member', 'friends'), ('removed', 'friends'), ('removed', 'other'), ('member', 'other'), ('seat', 'seats'), ('payer', 'paid'), ('host', 'friends')]:
        a.q(f"insert into memberships(profile_id,circle_id) values('{P[who]}','{C[k]}')")
    a.q(f"insert into memberships(profile_id,circle_id,granted_by_tier_id) values('{P['payer']}','{C['tier']}','{TIER}')")
    a.q(f"insert into posts(id,author_id,body,scope_id,visibility) values('{POST['group']}','{P['member']}','inside','{C['friends']}','group'),('{POST['other']}','{P['member']}','elsewhere','{C['other']}','group'),('{POST['public']}','{P['member']}','hello','{P['member']}','public')")
    for k, vis, scope, days in [('private', 'circle_only', 'friends', 7), ('repeat2', 'circle_only', 'friends', 14), ('public', 'public', 'friends', 7), ('other', 'circle_only', 'other', 7), ('past', 'circle_only', 'friends', -7), ('ticket', 'circle_only', 'friends', 8)]:
        a.q(f"insert into events(id,slug,visibility,scope_type,scope_id,host_id,starts_at) values('{EV[k]}','{k}','{vis}','circle','{C[scope]}','{P['host']}',now()+interval '{days} days')")
    a.q(f"insert into event_cohosts values('{EV['private']}','{P['cohost']}','accepted')")
    for k in ['private', 'repeat2', 'public', 'other', 'past']:
        a.q(f"insert into event_rsvps(event_id,profile_id,status,plus_ones) values('{EV[k]}','{P['removed']}','going',1)")
    a.q(f"insert into event_rsvps(event_id,profile_id,status,from_ticket_id) values('{EV['ticket']}','{P['removed']}','going','{uid('8',1)}')")
    a.q(f"insert into rooms(id,name,visibility,scope_id) values('{ROOM}','friends chat','circle','{C['friends']}'),('{ROOM2}','other chat','circle','{C['other']}')")
    for r in (ROOM, ROOM2):
        for who in ('member', 'removed', 'host'): a.q(f"insert into room_members values('{r}','{P[who]}')")
    a.q(f"insert into room_messages(room_id,author_id,body) values('{ROOM}','{P['member']}','private chat')")
    for tok, who in (('from-host', 'host'), ('from-removed', 'removed')):
        a.q(f"insert into invite_links(token,circle_id,created_by) values('{tok}','{C['friends']}','{P[who]}')")
    a.q('reset role')

def as_user(c, who, sql, expect=None, rows=False):
    """One request as a signed-in person, through RLS."""
    c.q('begin'); c.q(f"select set_config('request.jwt.claim.sub','{A[who]}',true)"); c.q('set local role authenticated')
    out = c.rows(sql) if rows else c.q(sql, expect)
    c.q('rollback' if expect else 'commit'); return out
def count(c, who, table, where): return int(as_user(c, who, f'select count(*) from {table} where {where}'))
def join(c, who, circle, expect=None):  # what every app door does: a service-role insert
    c.q('begin'); c.q('set local role service_role')
    out = c.q(f"insert into memberships(profile_id,circle_id) values('{P[who]}','{C[circle]}')", expect)
    c.q('rollback' if expect else 'commit'); return out
def remove(c, who, circle, by='host'):
    c.q('begin'); c.q('set local role service_role')
    out = json.loads(c.q(f"select remove_circle_member('{C[circle]}','{P[who]}','{P[by]}')")); c.q('commit'); return out
def enters(c, who, k):
    return as_user(c, who, f"select private.can_enter_circle(id,access,space_id,host_id) from circles where id='{C[k]}'") == 't'
def rsvp(ev, who, status='going'):
    return f"insert into event_rsvps(event_id,profile_id,status) values('{EV[ev]}','{P[who]}','{status}')"
def react(post, who): return f"insert into post_reactions(post_id,profile_id,reaction_type) values('{POST[post]}','{P[who]}','heart')"

def before():
    print('1. BEFORE the proposal: what deleting the membership row alone leaves open')
    with pgfix.database() as db:
        a = build(db); seed(a); b = db.client()
        a.q(f"delete from memberships where profile_id='{P['removed']}' and circle_id='{C['friends']}'")
        check('posts already close with the row (read policy)', count(b, 'removed', 'posts', f"id='{POST['group']}'"), 0)
        check('events already close with the row (read policy)', count(b, 'removed', 'events', f"id='{EV['private']}'"), 0)
        check('DEFECT chat room is still readable', count(b, 'removed', 'room_messages', f"room_id='{ROOM}'"), 1)
        as_user(b, 'removed', react('group', 'removed')); check('DEFECT a reaction to the hidden post is accepted', a.q('select count(*) from post_reactions'), '1')
        as_user(b, 'outsider', rsvp('private', 'outsider')); check('DEFECT an outsider can take a seat at a members-only event', a.q(f"select status from event_rsvps where event_id='{EV['private']}' and profile_id='{P['outsider']}'"), 'going')
        join(b, 'removed', 'friends'); check('DEFECT the old invite link puts the person straight back', count(b, 'removed', 'posts', f"id='{POST['group']}'"), 1)
        as_user(b, 'outsider', f"insert into posts(author_id,body,scope_id,visibility) values('{P['outsider']}','pub','{C['friends']}','public')"); check('DEFECT an outsider can post into the private Circle by marking it public', a.q("select count(*) from posts where body='pub'"), '1')
        for who, k in (('seat', 'seats'), ('payer', 'paid')):
            a.q(f"delete from memberships where profile_id='{P[who]}' and circle_id='{C[k]}'")
            check(f'DEFECT a removed {who} still enters the {k} Circle', enters(b, who, k), True)

def after():
    print('2. AFTER the proposal')
    with pgfix.database() as db:
        a = build(db); seed(a); b = db.client(); c = db.client()
        db.migration(a, 'circle_member_removals', ROOT); db.migration(a, 'circle_member_removals', ROOT)
        check('applying it (twice) removes nobody', a.q('select count(*) from circle_removals'), '0')
        for k, want in dict(friends=True, seats=False).items(): check(f'member enters {k}: {want}', enters(b, 'member', k), want)
        check('outsider does not enter', enters(b, 'outsider', 'friends'), False)
        check('member reads the post, chat and event', (count(b, 'member', 'posts', f"id='{POST['group']}'"), count(b, 'member', 'room_messages', 'true'), count(b, 'member', 'events', f"id='{EV['private']}'")), (1, 1, 1))
        as_user(b, 'member', react('group', 'member')); as_user(b, 'member', rsvp('private', 'member'))
        check('member reacts and answers', a.q(f"select count(*) from event_rsvps where profile_id='{P['member']}'"), '1')
        as_user(b, 'cohost', rsvp('private', 'cohost')); check('an accepted Co Host outside the Circle can answer', a.q(f"select count(*) from event_rsvps where profile_id='{P['cohost']}'"), '1')

        seats = int(a.q(f"select member_count from circles where id='{C['friends']}'"))
        out = remove(b, 'removed', 'friends')
        check('removal outcome', out['outcome'], 'removed')
        check('both coming gatherings of the series report a freed seat', sorted(out['freed_event_ids']), sorted([EV['private'], EV['repeat2']]))
        check('second call from another client changes nothing', remove(c, 'removed', 'friends'), {'outcome': 'already_removed'})
        check('member_count fell once', int(a.q(f"select member_count from circles where id='{C['friends']}'")), seats - 1)
        for who in ('removed', 'outsider'):
            check(f'{who}: no posts, chat, event, roster, or entry',
                  (count(b, who, 'posts', f"id='{POST['group']}'"), count(b, who, 'room_messages', f"room_id='{ROOM}'"), count(b, who, 'events', f"id='{EV['private']}'"), count(b, who, 'memberships', f"circle_id='{C['friends']}'"), enters(b, who, 'friends')), (0, 0, 0, 0, False))
        print('   stale tab, straight at the database:')
        as_user(b, 'removed', react('group', 'removed'), '42501'); check('reaction refused', a.q(f"select count(*) from post_reactions where profile_id='{P['removed']}'"), '0')
        as_user(b, 'removed', f"insert into posts(author_id,body,scope_id,visibility) values('{P['removed']}','x','{C['friends']}','group')", '42501'); check('members-only post refused', a.q("select count(*) from posts where body='x'"), '0')
        as_user(b, 'removed', f"insert into posts(author_id,body,scope_id,visibility) values('{P['removed']}','pub','{C['friends']}','public')", '42501'); as_user(b, 'member', f"insert into posts(author_id,body,scope_id,visibility) values('{P['member']}','pub-in','{C['friends']}','public')"); as_user(b, 'outsider', f"insert into posts(author_id,body,scope_id,visibility) values('{P['outsider']}','pub-open','{C['open']}','public')")
        check('a public post aimed at the private Circle: member yes, removed no; open Circle takes anyone', a.rows("select body from posts where body like 'pub%' order by body"), [('pub-in',), ('pub-open',)])
        as_user(b, 'removed', f"update event_rsvps set status='going' where event_id='{EV['private']}'", '42501')
        as_user(b, 'outsider', rsvp('private', 'outsider'), '42501'); check('answers refused, removed and outsider', a.q(f"select status from event_rsvps where event_id='{EV['private']}' and profile_id='{P['removed']}'"), 'not_going')
        as_user(b, 'removed', f"update event_rsvps set status='not_going' where event_id='{EV['ticket']}'"); check('withdrawing always works', a.q(f"select status from event_rsvps where event_id='{EV['ticket']}'"), 'not_going')
        as_user(b, 'removed', react('public', 'removed')); check('public posts are untouched', a.q(f"select count(*) from post_reactions where profile_id='{P['removed']}'"), '1')
        check('public, past and other-Circle answers kept', a.rows(f"select status from event_rsvps where profile_id='{P['removed']}' and event_id in ('{EV['public']}','{EV['past']}','{EV['other']}')"), [('going',)] * 3)
        check('second Circle: membership, chat and post kept', (count(b, 'removed', 'posts', f"id='{POST['other']}'"), a.q(f"select count(*) from room_members where room_id='{ROOM2}' and profile_id='{P['removed']}'")), (1, '1'))
        check('their own link is off, the Host link still works', a.rows('select token,is_active from invite_links order by token'), [('from-host', 't'), ('from-removed', 'f')])
        join(b, 'removed', 'friends', 'P0001'); check('invite link, QR or join is refused', enters(b, 'removed', 'friends'), False)
        a.q(f"insert into memberships(profile_id,circle_id,status) values('{P['removed']}','{C['friends']}','inactive')")
        a.q(f"update memberships set status='active' where profile_id='{P['removed']}' and circle_id='{C['friends']}'", 'P0001'); check('a dormant row cannot be woken', a.q(f"select status from memberships where profile_id='{P['removed']}' and circle_id='{C['friends']}'"), 'inactive')
        join(b, 'outsider', 'friends'); check('someone else can use the same Host link', enters(b, 'outsider', 'friends'), True)
        join(b, 'outsider', 'friends', '23505'); check('used twice: still one row', a.q(f"select count(*) from memberships where profile_id='{P['outsider']}'"), '1')

        print('   Space Circles:')
        for who, k in (('seat', 'seats'), ('payer', 'paid')):
            check(f'{who} enters {k} before', enters(b, who, k), True); remove(b, who, k)
            check(f'{who} removed from {k} no longer enters', enters(b, who, k), False)
        check('Space owner still enters every Space Circle', [enters(b, 'owner', k) for k in ('seats', 'paid', 'tier')], [True] * 3)
        check('platform staff still enter', enters(b, 'staff', 'friends'), True)
        remove(b, 'payer', 'tier'); a.q(f"insert into memberships(profile_id,circle_id,granted_by_tier_id) values('{P['payer']}','{C['tier']}','{TIER}')", 'P0001')
        check('a replayed paid-tier grant is refused', enters(b, 'payer', 'tier'), False)

        print('   guards:')
        check('the Host cannot be removed', remove(b, 'host', 'friends')['outcome'], 'is_host')
        check('a stranger is not a member, and is not barred', (remove(b, 'late', 'friends')['outcome'], a.q(f"select count(*) from circle_removals where profile_id='{P['late']}'")), ('not_member', '0'))
        for call in (f"select remove_circle_member('{C['friends']}','{P['member']}','{P['removed']}')", f"select readmit_circle_member('{C['friends']}','{P['removed']}')", 'select * from circle_removals', f"delete from circle_removals"):
            as_user(b, 'removed', call, '42501')
        check('a signed-in person cannot call either function or touch the table', a.q(f"select count(*) from circle_removals where profile_id='{P['removed']}'"), '1')
        a.q(f"select readmit_circle_member('{C['friends']}','{P['removed']}')"); check('let back in adds nobody', enters(b, 'removed', 'friends'), False)
        a.q(f"update memberships set status='active' where profile_id='{P['removed']}' and circle_id='{C['friends']}'"); check('then they may join again', enters(b, 'removed', 'friends'), True)
        a.q(f"insert into room_members values('{ROOM}','{P['removed']}') on conflict do nothing"); a.q(f"delete from memberships where profile_id='{P['removed']}' and circle_id='{C['friends']}'")
        check('leaving on your own closes the chat too, and bars nobody', (a.q(f"select count(*) from room_members where room_id='{ROOM}' and profile_id='{P['removed']}'"), a.q(f"select count(*) from circle_removals where profile_id='{P['removed']}'")), ('0', '0'))
        join(b, 'late', 'open'); check('an open member-created Circle still takes anyone', a.q(f"select member_count from circles where id='{C['open']}'"), '1')

        print('   two clients at once:')
        def blocked(fnc):
            res = {}
            def run():
                try: res['v'] = fnc()
                except BaseException as e: res['e'] = e
            t = threading.Thread(target=run); t.start(); time.sleep(0.4)
            assert t.is_alive(), 'the second client did not wait for the first'; return t, res
        b.q('begin'); b.q(f"select remove_circle_member('{C['friends']}','{P['member']}','{P['host']}')")
        t, r = blocked(lambda: c.q(f"insert into memberships(profile_id,circle_id) values('{P['member']}','{C['friends']}')", 'P0001'))
        b.q('commit'); t.join(); assert 'e' not in r, r
        check('removal first, join second: refused', enters(b, 'member', 'friends'), False)
        b.q('begin'); b.q(f"insert into memberships(profile_id,circle_id) values('{P['late']}','{C['friends']}')")
        t, r = blocked(lambda: c.q(f"select remove_circle_member('{C['friends']}','{P['late']}','{P['host']}')"))
        b.q('commit'); t.join(); assert 'e' not in r, r
        check('join first, removal second: removed', (json.loads(r['v'])['outcome'], enters(b, 'late', 'friends')), ('removed', False))
        b.q('begin'); b.q(f"select remove_circle_member('{C['other']}','{P['removed']}','{P['host']}')")
        t, r = blocked(lambda: c.q(f"select remove_circle_member('{C['other']}','{P['removed']}','{P['host']}')"))
        b.q('commit'); t.join(); assert 'e' not in r, r
        check('two managers remove the same person: one removal', json.loads(r['v'])['outcome'], 'already_removed')
        check('counts match the rows in every Circle', a.q("select count(*) from circles c where member_count <> (select count(*) from memberships m where m.circle_id=c.id and m.status='active')"), '0')

if __name__ == '__main__':
    before(); after(); print(f'{passed} checks passed on real PostgreSQL')
