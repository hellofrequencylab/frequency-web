"""Members-only posts of a closed Circle, read as real database roles on a disposable PostgreSQL.

No network, no shared database. The stand-in tables and the people come from circles_removal.py; the
policies and both feed readers are the repo's own SQL. Section 1 runs with every earlier migration
applied and records what someone outside the Circle can still read. Section 2 applies the proposal
20270402040100, twice, and asserts the rule for each kind of outsider.

The feed readers measure distance with PostGIS, which this fixture does not carry, so three
functions and the geography type are stand-ins that only have to exist: no check here passes a place.

Run:  PGFIX_DIR=/path/to/path-b/bin python3 test/local-db/circles_members_only_posts.py
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import circles_removal as base
from circles_removal import pgfix, ROOT, P, A, C, SPACE2, uid, as_user, count, remove, join, fn, policy, src, without_demo

passed = 0
def check(label, got, want):
    global passed
    assert got == want, f'{label}: got {got!r}, wanted {want!r}'
    passed += 1; print('  ok ', label)

POST = {k: uid('f', i) for i, k in enumerate(
    ['inside', 'reply', 'open', 'public_in', 'unlisted', 'later', 'second', 'cluster'], 11)}
HIDDEN = uid('e', 20)  # an unlisted closed Circle
# Everyone who is not in the listed private Circle `friends`.
#   outsider: signed in, in no Circle        seat: a member of another Circle (`seats`)
#   removed:  removed from `friends`         payer: a member of a Circle in the second Space
#   owner:    owns both Spaces, in no Circle
OUTSIDE = ['outsider', 'removed', 'seat', 'payer', 'owner']

EXTRA = """
create type geography as (lng double precision, lat double precision);
create function st_makepoint(double precision, double precision) returns geography language sql immutable as $$ select row($1, $2)::geography $$;
create function st_setsrid(geography, integer) returns geography language sql immutable as $$ select $1 $$;
create function st_distance(geography, geography) returns double precision language sql immutable as $$ select 0::double precision $$;
alter table circles add column geog geography;
alter table profiles add column display_name text, add column handle text, add column avatar_url text,
  add column membership_tier text, add column is_system boolean not null default false;
alter table posts add column hidden_at timestamptz, add column is_demo boolean not null default false,
  add column is_pinned boolean not null default false, add column created_at timestamptz not null default now(),
  add column media_urls text[], add column reaction_count integer default 0, add column comment_count integer default 0,
  add column engagement_score numeric default 0;
create table platform_flags(key text primary key, value boolean not null);
create table post_mentions(id uuid primary key default gen_random_uuid(), post_id uuid not null references posts(id) on delete cascade,
  profile_id uuid not null references profiles(id) on delete cascade, unique(post_id, profile_id));
alter table post_mentions enable row level security;
create policy "anyone can read mentions" on post_mentions for select using (true);
grant select on post_mentions, platform_flags to anon, authenticated; grant all on post_mentions, platform_flags to service_role;
"""

def build(db):
    a = base.build(db); base.seed(a)
    a.q(EXTRA)
    # The live reaction read rule in place of the base fixture's stand-in.
    a.q('drop policy "post_reactions: read" on post_reactions')
    a.q(policy('20270317000000', 'post_reactions: read (crew+)'))
    a.q(fn('20270227000000', 'post_scope_discoverable'))
    db.migration(a, 'circle_member_removals', ROOT)
    a.q("insert into platform_flags values ('feed_open', true), ('demo_mode', true)")
    db.migration(a, 'feed_reads_region_dispatch', ROOT)
    without_demo(a)
    a.q('set role service_role')
    a.q(f"insert into circles(id,name,slug,space_id,host_id,access,unlisted) values('{HIDDEN}','hidden','hidden','{base.ROOTSP}','{P['host']}','invite',true)")
    a.q(f"insert into memberships(profile_id,circle_id) values('{P['member']}','{HIDDEN}'),('{P['member']}','{C['open']}')")
    rows = [('inside', 'member', 'members only', C['friends'], 'group', None),
            ('reply', 'host', 'a reply inside', C['friends'], 'group', POST['inside']),
            ('open', 'member', 'open circle, members only', C['open'], 'group', None),
            ('public_in', 'member', 'public from inside', C['friends'], 'public', None),
            ('unlisted', 'member', 'unlisted circle', HIDDEN, 'group', None),
            ('later', 'member', 'another members-only post', C['friends'], 'group', None),
            ('second', 'payer', 'second space members only', C['tier'], 'group', None),
            ('cluster', 'host', 'announcement', C['friends'], 'cluster', None)]
    for k, who, body, scope, vis, parent in rows:
        a.q(f"insert into posts(id,author_id,body,scope_id,visibility,parent_id) values('{POST[k]}','{P[who]}','{body}','{scope}','{vis}',{repr(parent) if parent else 'null'})")
    a.q(f"insert into post_reactions(post_id,profile_id,reaction_type) values('{POST['inside']}','{P['host']}','heart'),('{POST['public_in']}','{P['host']}','heart')")
    a.q(f"insert into post_mentions(post_id,profile_id) values('{POST['inside']}','{P['host']}'),('{POST['public_in']}','{P['host']}')")
    a.q('reset role')
    return a

def feed(c, who, scoped=None):
    """The bodies one signed-in person's feed returns, sorted."""
    call = (f"scoped_feed_for_viewer(array['{scoped}']::uuid[], 'recent', 100)" if scoped
            else "feed_for_viewer('recent', 100)")
    return sorted(r[0] for r in as_user(c, who, f'select body from {call}', rows=True))
def sees(c, who, body, scoped=None): return body in feed(c, who, scoped)
def side(c, who, table, post='inside'): return count(c, who, table, f"post_id='{POST[post]}'")

def before():
    print('1. BEFORE the proposal (every earlier migration applied, open feed switch on as seeded)')
    with pgfix.database() as db:
        a = build(db); b = db.client()
        remove(b, 'removed', 'friends')
        check('a member reads the members-only post in the main feed', sees(b, 'member', 'members only'), True)
        for who in OUTSIDE:
            check(f'DEFECT {who}: the main feed returns the listed private Circle\'s members-only post', sees(b, who, 'members only'), True)
            check(f'DEFECT {who}: reads who reacted to it', side(b, who, 'post_reactions'), 1)
            check(f'DEFECT {who}: reads who was mentioned in it', side(b, who, 'post_mentions'), 1)
            check(f'{who}: the Circle page reader already withholds a second one', sees(b, who, 'another members-only post', C['friends']), False)
            check(f'{who}: a direct read of the post and its reply was already closed', count(b, who, 'posts', f"id in ('{POST['inside']}','{POST['reply']}')"), 0)
            check(f'{who}: the Circle page reader already withholds the real post', sees(b, who, 'members only', C['friends']), False)
        check('DEFECT a member of the first Space\'s Circle reads the second Space\'s members-only post', sees(b, 'seat', 'second space members only'), True)
        b.q('begin'); b.q('set local role anon')
        check('DEFECT signed out: reads who was mentioned in it', b.q(f"select count(*) from post_mentions where post_id='{POST['inside']}'"), '1')
        b.q('rollback')

def after():
    print('2. AFTER the proposal')
    with pgfix.database() as db:
        a = build(db); b = db.client()
        remove(b, 'removed', 'friends')
        db.migration(a, 'members_only_posts_stay_in_the_circle', ROOT); db.migration(a, 'members_only_posts_stay_in_the_circle', ROOT)
        check('applying it twice leaves one policy per table', a.q("select count(*) from pg_policies where policyname like '%members-only posts stay in a closed circle'"), '3')
        for who in ('member', 'host'):
            check(f'{who}: main feed, Circle page, direct read, reply, reactions, mentions',
                  (sees(b, who, 'members only'), sees(b, who, 'members only', C['friends']),
                   count(b, who, 'posts', f"id in ('{POST['inside']}','{POST['reply']}')"), side(b, who, 'post_reactions'), side(b, who, 'post_mentions')),
                  (True, True, 2, 1, 1))
        for who in OUTSIDE:
            check(f'{who}: nothing of the members-only post by any read',
                  (sees(b, who, 'members only'), sees(b, who, 'another members-only post'), sees(b, who, 'unlisted circle'),
                   sees(b, who, 'members only', C['friends']), sees(b, who, 'another members-only post', C['friends']),
                   count(b, who, 'posts', f"id in ('{POST['inside']}','{POST['reply']}','{POST['later']}','{POST['unlisted']}')"),
                   side(b, who, 'post_reactions'), side(b, who, 'post_mentions')),
                  (False, False, False, False, False, 0, 0, 0))
            check(f'{who}: a public post written from inside, its reactions and mentions, still read',
                  (sees(b, who, 'public from inside'), side(b, who, 'post_reactions', 'public_in'), side(b, who, 'post_mentions', 'public_in')), (True, 1, 1))
            check(f'{who}: an open Circle\'s members-only post still rides the open feed switch', sees(b, who, 'open circle, members only'), True)
        check('second Space: its member reads its members-only post', sees(b, 'payer', 'second space members only'), True)
        for who in ('member', 'seat', 'outsider', 'removed', 'owner'):
            check(f'second Space: {who} does not', (sees(b, who, 'second space members only'), count(b, who, 'posts', f"id='{POST['second']}'")), (False, 0))
        b.q('begin'); b.q('set local role anon')
        check('signed out: no post, reaction or mention of it; the public post still reads',
              (b.q(f"select count(*) from posts where id='{POST['inside']}'"), b.q(f"select count(*) from post_reactions where post_id='{POST['inside']}'"),
               b.q(f"select count(*) from post_mentions where post_id='{POST['inside']}'"), b.q(f"select count(*) from posts where id='{POST['public_in']}'"),
               b.q(f"select count(*) from post_mentions where post_id='{POST['public_in']}'")), ('0', '0', '0', '1', '1'))
        b.q('rollback')
        b.q('begin'); b.q('set local role anon'); b.q("select count(*) from feed_for_viewer('recent', 10)", '42501'); b.q('rollback')
        check('signed out: the feed reader stays closed', True, True)

        print('   a removal, then being let back in')
        check('before removal: the member reads it', (sees(b, 'member', 'members only'), side(b, 'member', 'post_reactions')), (True, 1))
        remove(b, 'member', 'friends')
        check('removed: gone from the feed, the Circle page, the direct read and the reactions in the same moment',
              (sees(b, 'member', 'members only'), sees(b, 'member', 'members only', C['friends']), count(b, 'member', 'posts', f"id='{POST['inside']}'"), side(b, 'member', 'post_reactions')),
              (False, False, 0, 0))
        check('removed: their own members-only post is closed to them too', count(b, 'member', 'posts', f"author_id='{P['member']}' and scope_id='{C['friends']}' and visibility='group'"), 0)
        check('removed: their other Circles are untouched', sees(b, 'member', 'unlisted circle'), True)
        join(b, 'member', 'friends', 'P0001')
        check('removed: a join is refused, so nothing reopens', sees(b, 'member', 'members only'), False)
        b.q('begin'); b.q('set local role service_role'); b.q(f"select readmit_circle_member('{C['friends']}','{P['member']}')"); b.q('commit')
        check('let back in but not yet joined: still closed', sees(b, 'member', 'members only'), False)
        join(b, 'member', 'friends')
        check('joined again: reads it again', (sees(b, 'member', 'members only'), side(b, 'member', 'post_mentions')), (True, 1))

        print('   the open feed switch off, and service role')
        a.q("update platform_flags set value = false where key = 'feed_open'")
        check('switch off: a member still reads it, an outsider still does not', (sees(b, 'member', 'members only'), sees(b, 'outsider', 'members only')), (True, False))
        check('switch off: an open Circle\'s members-only post goes back to its members', (sees(b, 'member', 'open circle, members only'), sees(b, 'outsider', 'open circle, members only')), (True, False))
        b.q('begin'); b.q('set local role service_role')
        check('service role still reads every row (the app must apply the rule itself there)', b.q(f"select count(*) from posts where id='{POST['inside']}'"), '1')
        b.q('rollback')

if __name__ == '__main__':
    before(); after(); print(f'{passed} checks passed on real PostgreSQL')
