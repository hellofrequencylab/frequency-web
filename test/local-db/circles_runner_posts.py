"""Whoever runs a closed Circle posts members-only in it, as real database roles on a disposable PostgreSQL.

No network, no shared database. Tables, people and posts come from circles_runner_reads.py; the
INSERT policies are the repo's own SQL (the live "posts: insert (crew+ in scope)" from
20270346028800 and the proposals). Section 1 has every earlier proposal applied (through
20270402040200) and records that the Host and the steward can read and cannot write. Section 2
applies 20270402040400, twice.

Run:  PGFIX_DIR=/path/to/path-b/bin python3 test/local-db/circles_runner_posts.py
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import circles_runner_reads as reads
from circles_removal import pgfix, ROOT, P, C, SPACE, SPACE2, as_user, count, remove, policy

passed = 0
def check(label, got, want):
    global passed
    assert got == want, f'{label}: got {got!r}, wanted {want!r}'
    passed += 1; print('  ok ', label)

def build(db):
    a = reads.build(db)
    if a.q("select count(*) from pg_policies where tablename='posts' and policyname='posts: insert (crew+ in scope)'") == '0':
        a.q(policy('20270346028800', 'posts: insert (crew+ in scope)'))
    db.migration(a, 'members_only_posts_stay_in_the_circle', ROOT)
    db.migration(a, 'whoever_runs_a_circle_reads_it', ROOT)
    return a

def write(c, who, circle, body, expect=None, author=None, visibility='group', kind='feed', parent=None):
    """One INSERT as a signed-in person, through RLS. Returns True when the row was written."""
    sql = (f"insert into posts(author_id,body,scope_id,visibility,post_type,parent_id) values("
           f"'{P[author or who]}','{body}','{C[circle]}','{visibility}','{kind}',{repr(parent) if parent else 'null'})")
    as_user(c, who, sql, expect)
    return expect is None
def refused(c, who, circle, body='nope', **k): write(c, who, circle, body, '42501', **k); return True
def rows(a, body): return int(a.q(f"select count(*) from posts where body='{body}'"))

def before():
    print('1. BEFORE 20270402040400 (reads allowed by 20270402040200)')
    with pgfix.database() as db:
        a = build(db); b = db.client()
        check('the Host reads the Circle they host with no membership row', count(b, 'host', 'posts', f"id='{reads.POST['other_in']}'"), 1)
        check('DEFECT the Host cannot post members-only in it', refused(b, 'host', 'other'), True)
        check('DEFECT the Space owner cannot post members-only in their Space\'s Circle', refused(b, 'owner', 'tier'), True)
        check('DEFECT the Space editor cannot either', refused(b, 'late', 'tier'), True)
        check('nothing was written', rows(a, 'nope'), 0)

def after():
    print('2. AFTER 20270402040400 (applied twice)')
    with pgfix.database() as db:
        a = build(db); b = db.client()
        remove(b, 'removed', 'other'); remove(b, 'removed', 'friends')
        db.migration(a, 'whoever_runs_a_circle_posts_in_it', ROOT); db.migration(a, 'whoever_runs_a_circle_posts_in_it', ROOT)
        check('posts keeps one permissive INSERT policy', a.q("select count(*) from pg_policies where schemaname = 'public' and tablename = 'posts' and permissive = 'PERMISSIVE' and cmd = 'INSERT'"), '1')
        check('that policy asks who runs the circle', a.q("select count(*) from pg_policies where schemaname = 'public' and tablename = 'posts' and cmd = 'INSERT' and coalesce(qual, with_check) like '%runs_circle%'"), '1')

        print('   who runs the Circle')
        check('the Host posts members-only with no membership row', (write(b, 'host', 'other', 'from the host'), rows(a, 'from the host')), (True, 1))
        check('a member of that Circle reads what the Host wrote; an outsider does not',
              (count(b, 'member', 'posts', "body='from the host'"), count(b, 'outsider', 'posts', "body='from the host'")), (1, 0))
        check('the Space owner posts in the closed Circle of each Space they own',
              (write(b, 'owner', 'tier', 'from the owner'), write(b, 'owner', 'paid', 'owner in studio')), (True, True))
        check('the Space editor posts in the closed Circle of the Space they edit', write(b, 'late', 'tier', 'from the editor'), True)
        check('its member reads the steward\'s post', count(b, 'payer', 'posts', "body in ('from the owner','from the editor')"), 2)
        check('a member posts as before', write(b, 'member', 'other', 'from a member'), True)

        print('   still refused')
        for who in ('outsider', 'removed', 'seat', 'payer', 'owner', 'late', 'staff', 'cohost'):
            check(f'{who}: no members-only post into a Circle in no Space they neither host nor belong to', refused(b, who, 'other'), True)
        for who in ('outsider', 'removed', 'seat', 'owner', 'late', 'staff'):
            check(f'{who}: none into the listed private Circle `friends`', refused(b, who, 'friends'), True)
        check('an editor of the second Space: none into Sample Studio\'s Circle', refused(b, 'late', 'paid'), True)
        check('a viewer seat on Sample Studio: none into its closed Circle', refused(b, 'seat', 'paid'), True)
        check('an editor seat that is no longer active: none', refused(b, 'cohost', 'tier'), True)
        check('platform staff with no seat: none into a Space\'s closed Circle', (refused(b, 'staff', 'tier'), refused(b, 'staff', 'paid')), (True, True))
        for who in ('member', 'seat', 'outsider', 'removed'):
            check(f'second Space: {who} of the first Space posts nothing into it', refused(b, who, 'tier'), True)
        b.q('begin'); b.q('set local role anon')
        b.q(f"insert into posts(author_id,body,scope_id,visibility) values('{P['host']}','nope','{C['other']}','group')", '42501'); b.q('rollback')
        check('signed out: refused', True, True)
        check('nothing of any refusal was written', rows(a, 'nope'), 0)

        print('   the new way in opens nothing else')
        check('the Host cannot write as someone else', refused(b, 'host', 'other', author='member'), True)
        check('the Host cannot use it for a platform post type', refused(b, 'host', 'other', kind='system'), True)
        check('a reply is not a browser-role insert for the Host, as for everyone', refused(b, 'host', 'other', parent=reads.POST['other_in']), True)
        check('nor for a member', refused(b, 'member', 'other', parent=reads.POST['other_in']), True)
        check('the steward gets no announcement into the Circle from this policy', refused(b, 'late', 'tier', visibility='cluster'), True)
        check('a steward\'s public post aimed at a closed Circle of another Space is still refused', refused(b, 'late', 'paid', visibility='public'), True)

        print('   the right ends in the same moment the role does')
        a.q(f"update space_members set status='removed' where space_id='{SPACE2}' and profile_id='{P['late']}'")
        check('editor seat ended: refused', refused(b, 'late', 'tier'), True)
        a.q(f"update space_members set status='active' where space_id='{SPACE2}' and profile_id='{P['late']}'")
        a.q(f"update spaces set status='suspended' where id='{SPACE2}'")
        check('Space suspended: its owner and editor are refused', (refused(b, 'owner', 'tier'), refused(b, 'late', 'tier')), (True, True))
        check('Space suspended: the Circle\'s own member still posts', write(b, 'payer', 'tier', 'member while suspended'), True)
        a.q(f"update spaces set status='active' where id='{SPACE2}'")
        a.q(f"update circles set host_id='{P['late']}' where id='{C['other']}'")
        check('Circle handed to a new Host: the old Host is refused, the new Host posts', (refused(b, 'host', 'other'), write(b, 'late', 'other', 'from the new host')), (True, True))
        check('nothing of any refusal was written', rows(a, 'nope'), 0)

if __name__ == '__main__':
    before(); after(); print(f'{passed} checks passed on real PostgreSQL')
