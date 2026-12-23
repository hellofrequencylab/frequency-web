"""Whoever runs a closed Circle reads its members-only posts, as real database roles on a disposable PostgreSQL.

No network, no shared database. The tables, people and posts come from circles_removal.py and
circles_members_only_posts.py; the policies and both feed readers are the repo's own SQL.

Section 1 runs with every earlier proposal applied (through 20270402040100) and records that a Host
with no membership row, and a steward of the Space that owns the Circle, cannot read it.
Section 2 applies 20270402040200, twice, and asserts who reads and who is still refused.
Section 3 is the removed author: what the database gives them, and what their Journal's own read
(service role, their own top-level rows) can and cannot carry.

Run:  PGFIX_DIR=/path/to/path-b/bin python3 test/local-db/circles_runner_reads.py
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import circles_members_only_posts as posts
from circles_removal import pgfix, ROOT, P, C, SPACE, SPACE2, uid, as_user, count, remove

passed = 0
def check(label, got, want):
    global passed
    assert got == want, f'{label}: got {got!r}, wanted {want!r}'
    passed += 1; print('  ok ', label)

# `other`: a listed invite Circle in no Space. The Host hosts it and holds NO membership row there.
# `paid`:  a closed Circle of Sample Studio (SPACE).   `tier`: a closed Circle of the second Space.
POST = {k: uid('f', i) for i, k in enumerate(['other_in', 'other_reply', 'paid_in'], 41)}
SECOND = posts.POST['second']  # written by the payer in `tier`

def build(db):
    a = posts.build(db)
    a.q('set role service_role')
    a.q(f"insert into posts(id,author_id,body,scope_id,visibility,parent_id) values"
        f"('{POST['other_in']}','{P['member']}','other circle members only','{C['other']}','group',null),"
        f"('{POST['other_reply']}','{P['removed']}','a reply in other','{C['other']}','group','{POST['other_in']}'),"
        f"('{POST['paid_in']}','{P['payer']}','studio circle members only','{C['paid']}','group',null)")
    for k in ('other_in', 'paid_in'):
        a.q(f"insert into post_reactions(post_id,profile_id,reaction_type) values('{POST[k]}','{P['member']}','heart')")
        a.q(f"insert into post_mentions(post_id,profile_id) values('{POST[k]}','{P['member']}')")
    a.q(f"insert into post_reactions(post_id,profile_id,reaction_type) values('{SECOND}','{P['payer']}','heart')")
    # Seats on the second Space: `late` edits it, `cohost` held an editor seat that is no longer active.
    # `seat` already holds a viewer seat on Sample Studio. `staff` is platform staff with no seat.
    a.q(f"insert into space_members values('{SPACE2}','{P['late']}','editor','active'),('{SPACE2}','{P['cohost']}','editor','inactive')")
    a.q('reset role')
    return a

def reads(c, who, key, body, circle):
    """Every way one post is read: main feed, Circle page, direct, reactions, mentions."""
    pid = POST.get(key) or posts.POST[key]
    return (posts.sees(c, who, body), posts.sees(c, who, body, C[circle]),
            count(c, who, 'posts', f"id='{pid}'"), count(c, who, 'post_reactions', f"post_id='{pid}'"),
            count(c, who, 'post_mentions', f"post_id='{pid}'"))
OTHER = ('other_in', 'other circle members only', 'other')
PAID = ('paid_in', 'studio circle members only', 'paid')
TIER = ('second', 'second space members only', 'tier')
NOTHING = (False, False, 0, 0, 0)

def before():
    print('1. BEFORE 20270402040200 (every earlier proposal applied)')
    with pgfix.database() as db:
        a = build(db); b = db.client()
        db.migration(a, 'members_only_posts_stay_in_the_circle', ROOT)
        check('the Host holds no membership row in the Circle they host',
              a.q(f"select count(*) from memberships where profile_id='{P['host']}' and circle_id='{C['other']}'"), '0')
        check('DEFECT Host with no membership row: the Circle page reader returns none of its members-only posts',
              posts.sees(b, 'host', 'other circle members only', C['other']), False)
        check('DEFECT Host with no membership row: no direct read of the post or its reply',
              count(b, 'host', 'posts', f"id in ('{POST['other_in']}','{POST['other_reply']}')"), 0)
        a.q("update platform_flags set value = false where key = 'feed_open'")
        check('DEFECT Host with no membership row: not in the main feed once the open feed switch is off',
              posts.sees(b, 'host', 'other circle members only'), False)
        a.q("update platform_flags set value = true where key = 'feed_open'")
        check('DEFECT Space owner: nothing of their own Space\'s closed Circle', reads(b, 'owner', *TIER), NOTHING)
        check('DEFECT Space editor: nothing of their own Space\'s closed Circle', reads(b, 'late', *TIER), NOTHING)

def after():
    print('2. AFTER 20270402040200')
    with pgfix.database() as db:
        a = build(db); b = db.client()
        db.migration(a, 'members_only_posts_stay_in_the_circle', ROOT)
        remove(b, 'removed', 'other'); remove(b, 'removed', 'friends')
        db.migration(a, 'whoever_runs_a_circle_reads_it', ROOT); db.migration(a, 'whoever_runs_a_circle_reads_it', ROOT)
        check('posts keeps one permissive SELECT policy', a.q("select count(*) from pg_policies where schemaname = 'public' and tablename = 'posts' and permissive = 'PERMISSIVE' and cmd = 'SELECT'"), '1')
        check('that policy asks who runs the circle', a.q("select count(*) from pg_policies where schemaname = 'public' and tablename = 'posts' and cmd = 'SELECT' and coalesce(qual, with_check) like '%runs_circle%'"), '1')
        check('the earlier three restrictive policies are still in place', a.q("select count(*) from pg_policies where policyname like '%members-only posts stay in a closed circle'"), '3')

        print('   the Host, with no membership row')
        check('Host: main feed, Circle page, direct read, reactions, mentions', reads(b, 'host', *OTHER), (True, True, 1, 1, 1))
        check('Host: reads the reply inside', count(b, 'host', 'posts', f"id='{POST['other_reply']}'"), 1)
        a.q("update platform_flags set value = false where key = 'feed_open'")
        check('Host: still in the main feed with the open feed switch off', posts.sees(b, 'host', 'other circle members only'), True)
        check('switch off: an outsider and a removed member still read nothing', (reads(b, 'outsider', *OTHER), reads(b, 'removed', *OTHER)), (NOTHING, NOTHING))
        a.q("update platform_flags set value = true where key = 'feed_open'")
        check('a member of that Circle reads it as before', reads(b, 'member', *OTHER), (True, True, 1, 1, 1))

        print('   a steward of the Space that owns the Circle')
        check('Space owner: reads the second Space\'s closed Circle', reads(b, 'owner', *TIER), (True, True, 1, 1, 0))
        check('Space owner: reads Sample Studio\'s closed Circle', reads(b, 'owner', *PAID), (True, True, 1, 1, 1))
        check('Space editor: reads the closed Circle of the Space they edit', reads(b, 'late', *TIER), (True, True, 1, 1, 0))
        check('its member reads it as before', reads(b, 'payer', *TIER), (True, True, 1, 1, 0))

        print('   still refused')
        for who in ('outsider', 'removed', 'seat', 'payer', 'owner', 'late', 'staff', 'cohost'):
            check(f'{who}: nothing of a Circle in no Space that they neither host nor belong to', reads(b, who, *OTHER), NOTHING)
        for who in ('outsider', 'removed', 'seat', 'owner', 'late', 'staff'):
            check(f'{who}: nothing of the listed private Circle `friends`', posts.sees(b, who, 'members only') or count(b, who, 'posts', f"id='{posts.POST['inside']}'") > 0, False)
        check('removed member: the reply they wrote in the Circle is closed to them too', count(b, 'removed', 'posts', f"id='{POST['other_reply']}'"), 0)
        check('an editor of the second Space reads nothing of Sample Studio\'s Circle', reads(b, 'late', *PAID), NOTHING)
        check('a viewer seat on Sample Studio reads nothing of its closed Circle', reads(b, 'seat', *PAID), NOTHING)
        check('an editor seat that is no longer active reads nothing', reads(b, 'cohost', *TIER), NOTHING)
        check('platform staff with no seat read nothing of a Space\'s closed Circle', (reads(b, 'staff', *TIER), reads(b, 'staff', *PAID)), (NOTHING, NOTHING))
        for who in ('member', 'seat', 'outsider', 'removed'):
            check(f'second Space: {who} of the first Space reads nothing of it', reads(b, who, *TIER), NOTHING)
        b.q('begin'); b.q('set local role anon')
        check('signed out: no post, reaction or mention of either Circle',
              (b.q(f"select count(*) from posts where id in ('{POST['other_in']}','{SECOND}')"),
               b.q(f"select count(*) from post_reactions where post_id in ('{POST['other_in']}','{SECOND}')"),
               b.q(f"select count(*) from post_mentions where post_id='{POST['other_in']}'")), ('0', '0', '0'))
        b.q('rollback')
        b.q('begin'); b.q('set local role anon')
        check('signed out: runs no Circle', b.q("select count(*) from public.circles c where private.runs_circle(c.id)") + b.q(f"select count(*) from unnest(array{list(C.values())}::uuid[]) as i(id) where private.runs_circle(i.id) is not false"), '00')
        b.q('rollback')

        print('   the right ends in the same moment the role does')
        a.q(f"update space_members set status='removed' where space_id='{SPACE2}' and profile_id='{P['late']}'")
        check('editor seat ended: reads nothing', reads(b, 'late', *TIER), NOTHING)
        a.q(f"update space_members set status='active' where space_id='{SPACE2}' and profile_id='{P['late']}'")
        a.q(f"update spaces set status='suspended' where id='{SPACE2}'")
        check('Space suspended: its owner and editor read nothing through stewardship', (reads(b, 'owner', *TIER), reads(b, 'late', *TIER)), (NOTHING, NOTHING))
        check('Space suspended: the Circle\'s own member still reads it', reads(b, 'payer', *TIER), (True, True, 1, 1, 0))
        a.q(f"update spaces set status='active' where id='{SPACE2}'")
        check('Space active again: its owner reads again', reads(b, 'owner', *TIER), (True, True, 1, 1, 0))
        a.q(f"update circles set host_id='{P['late']}' where id='{C['other']}'")
        check('Circle handed to a new Host: the old Host reads nothing', reads(b, 'host', *OTHER), NOTHING)
        check('Circle handed to a new Host: the new Host reads it', reads(b, 'late', *OTHER), (True, True, 1, 1, 1))
        a.q(f"update circles set host_id='{P['host']}' where id='{C['other']}'")
        a.q(f"update circles set space_id='{SPACE}' where id='{C['tier']}'")
        check('Circle moved to another Space: the old Space\'s editor reads nothing', reads(b, 'late', *TIER), NOTHING)
        a.q(f"update circles set space_id='{SPACE2}' where id='{C['tier']}'")

        print('   an open Circle and public posts are untouched')
        for who in ('outsider', 'removed'):
            check(f'{who}: an open Circle\'s members-only post still rides the open feed switch', posts.sees(b, who, 'open circle, members only'), True)
            check(f'{who}: a public post written from inside still reads', posts.sees(b, who, 'public from inside'), True)

def removed_author():
    print('3. A removed author and their own members-only posts')
    with pgfix.database() as db:
        a = build(db); b = db.client()
        db.migration(a, 'members_only_posts_stay_in_the_circle', ROOT)
        db.migration(a, 'whoever_runs_a_circle_reads_it', ROOT)
        a.q('set role service_role')
        a.q(f"insert into posts(author_id,body,scope_id,visibility,parent_id) values('{P['removed']}','a later reply to the removed author','{C['friends']}','group','{posts.POST['inside']}')")
        a.q('reset role')
        mine = f"author_id='{P['member']}' and scope_id='{C['friends']}' and visibility='group'"
        check('before removal: the author reads their three members-only posts in the Circle', count(b, 'member', 'posts', mine), 3)
        remove(b, 'member', 'friends')
        check('removed author, as themselves: no row of their own members-only posts', count(b, 'member', 'posts', mine), 0)
        check('removed author, as themselves: no reply under their post', count(b, 'member', 'posts', f"parent_id='{posts.POST['inside']}'"), 0)
        check('removed author, as themselves: no reaction or mention on it',
              (count(b, 'member', 'post_reactions', f"post_id='{posts.POST['inside']}'"), count(b, 'member', 'post_mentions', f"post_id='{posts.POST['inside']}'")), (0, 0))
        check('removed author, as themselves: neither feed returns it', (posts.sees(b, 'member', 'members only'), posts.sees(b, 'member', 'members only', C['friends'])), (False, False))
        # The Journal's read, statement for statement (components/widgets/journal/journal-entries.tsx):
        # service role, the viewer's own rows, top level only, not hidden, five plain columns.
        b.q('begin'); b.q('set local role service_role')
        journal = b.rows(f"select id, body, media_urls, post_type, created_at from posts where author_id='{P['member']}' and parent_id is null and hidden_at is null order by created_at desc limit 60")
        b.q('rollback')
        bodies = sorted(r[1] for r in journal)
        check('Journal read: the removed author still gets their own members-only words', 'members only' in bodies, True)
        check('Journal read: every row is one they wrote', a.q(f"select count(*) from posts where id in ({','.join(repr(r[0]) for r in journal)}) and author_id <> '{P['member']}'"), '0')
        check('Journal read: no reply from the Circle rides along', [x for x in bodies if 'reply' in x], [])
        check('Journal read: five plain columns, so no reaction, reply count or author of a reply', len(journal[0]), 5)
        check('nobody else gets it back: an outsider, and a visitor to the Circle page', (posts.sees(b, 'outsider', 'members only'), posts.sees(b, 'outsider', 'members only', C['friends'])), (False, False))
        check('a member still inside reads the removed author\'s post', count(b, 'host', 'posts', f"id='{posts.POST['inside']}'"), 1)

if __name__ == '__main__':
    before(); after(); removed_author(); print(f'{passed} checks passed on real PostgreSQL')
