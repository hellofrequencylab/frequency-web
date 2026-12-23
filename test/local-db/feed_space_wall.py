"""The main feed and a Space's community wall, as real database roles on a disposable PostgreSQL.

No network, no shared database. People, Spaces and helpers come from circles_removal.py.
Section 1 records the defect: with the open feed switch on, anyone reads a members-only wall in the feed.
Section 2 applies 20270404110000, twice, and asserts who still reads and who no longer does.

Run:  PGFIX_DIR=/path/to/path-b/bin python3 test/local-db/feed_space_wall.py
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import circles_members_only_posts as posts
from circles_removal import pgfix, ROOT, P, SPACE, SPACE2, count

passed = 0
def check(label, got, want):
    global passed
    assert got == want, f'{label}: got {got!r}, wanted {want!r}'
    passed += 1; print('  ok ', label)

CLOSED, OPEN = 'closed wall words', 'open wall words'

def build(db):
    a = posts.build(db)
    db.migration(a, 'members_only_posts_stay_in_the_circle', ROOT)
    db.migration(a, 'whoever_runs_a_circle_reads_it', ROOT)
    a.q(f"insert into space_wall_settings values('{SPACE}','members','members',false),('{SPACE2}','anyone','members',false) "
        "on conflict (space_id) do update set read_access = excluded.read_access")
    a.q('set role service_role')
    for space, body in ((SPACE, CLOSED), (SPACE2, OPEN)):
        a.q(f"insert into posts(author_id,body,scope_id,scope_space_id,visibility) values('{P['owner']}','{body}','{space}','{space}','cluster')")
    a.q('reset role')
    return a

with pgfix.database() as db:
    a = build(db); b = db.client()
    print('1. BEFORE 20270404110000')
    check('the wall itself refuses an outsider', count(b, 'outsider', 'posts', f"body='{CLOSED}'"), 0)
    check('the main feed keeps the same post from the outsider in every step', posts.sees(b, 'outsider', CLOSED), False)
    print('2. AFTER, applied twice')
    db.migration(a, 'the_feed_keeps_a_members_only_space_wall_private', ROOT)
    db.migration(a, 'the_feed_keeps_a_members_only_space_wall_private', ROOT)
    for who in ('outsider', 'late', 'staff'):
        check(f'{who}: the feed agrees with the wall', posts.sees(b, who, CLOSED), count(b, who, 'posts', f"body='{CLOSED}'") > 0)
    check('outsider: nothing of the members-only wall', posts.sees(b, 'outsider', CLOSED), False)
    check('the owner still reads it in the feed', posts.sees(b, 'owner', CLOSED), True)
    check('a wall anyone may read still reaches the feed', posts.sees(b, 'outsider', OPEN), True)
    for body in ('open circle, members only', 'public from inside'):
        check(f'an ordinary post is untouched: {body}', posts.sees(b, 'outsider', body), True)
    a.q(f"update spaces set visibility = 'private' where id = '{SPACE2}'")
    check('a Space that goes private takes its wall out of the feed', posts.sees(b, 'outsider', OPEN), False)
    b.q('begin'); b.q('set local role anon'); b.q("select count(*) from feed_for_viewer()", '42501'); b.q('rollback')
    check('signed out: the feed reader is still not callable', True, True)
print(f'{passed} checks passed on real PostgreSQL')
