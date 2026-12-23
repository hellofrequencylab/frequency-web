"""Personal and Space Spotlight publishing, separately, on a real, disposable PostgreSQL 17 with two sessions.
The repo's own functions: merge_profile_meta, merge_profile_meta_path (personal, as the signed-in member) and
merge_space_spotlight, merge_active_space_spotlight (Space, as service_role). A member unpublishes in one
session; a second session that still shows the page as live saves its draft. The page stays withdrawn.
run: PGFIX_DIR=<path-b>/bin python3 test/local-db/spotlight_personal_publish.py
"""
import json, os, sys, threading, time
from pathlib import Path
root = Path(__file__).resolve().parents[2]
if not os.path.exists(os.path.join(os.environ.get('PGFIX_DIR', ''), 'pgfix.py')):
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, os.environ['PGFIX_DIR'])
import pgfix
ME, OTHER = '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000a2'   # profiles
ME_AUTH, OTHER_AUTH = '00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000b2'
SPACE = '00000000-0000-4000-8000-0000000000c1'
lit = lambda v: "'" + json.dumps(v).replace("'", "''") + "'::jsonb"
path = lambda who, patch: f"select public.merge_profile_meta_path('{who}', array['spotlight'], {lit(patch)})"
top = lambda who, patch: f"select public.merge_profile_meta('{who}', {lit(patch)})"
space = lambda patch: f"select public.merge_active_space_spotlight('{SPACE}', {lit(patch)})"
# The stale tab's saves: the link page, the theme, the background and the grid. None of them names `published`.
DRAFTS = [top(ME, {'spotlightPage': {'links': [{'id': 'l1', 'title': 'Sample link', 'url': 'https://example.test/'}]}}),
          path(ME, {'theme': {'accent': 'dawn'}}), path(ME, {'background': {'kind': 'plain'}}),
          top(ME, {'entityGrid': {'rows': []}})]

def member(c, auth):   # a signed-in member's session, as PostgREST sets it
    c.q(f"set role authenticated; select set_config('request.jwt.claim.sub', '{auth}', false); select set_config('request.jwt.claim.role', 'authenticated', false)")

def waits(first, second, sql1, sql2):
    """second starts while first holds the row in an open transaction, and must wait for its commit"""
    first.q('begin'); first.q(sql1)
    t = threading.Thread(target=lambda: second.q(sql2)); t.start()
    time.sleep(.4); assert t.is_alive(), 'the second save did not wait for the row lock'
    first.q('commit'); t.join(10); assert not t.is_alive()

with pgfix.database() as db:
    admin, a, b = db.client(), db.client(), db.client()
    admin.q("""create table public.profiles (id uuid primary key, auth_user_id uuid, handle text, meta jsonb, current_streak int, longest_streak int);
               create table public.spaces (id uuid primary key, preferences jsonb, status text not null default 'active');
               grant usage on schema public, auth to anon, authenticated, service_role;
               grant select, update on public.spaces to service_role""")
    for m in ('merge_profile_meta_rpc', 'merge_profile_meta_path', 'merge_space_spotlight', 'spotlight_save_needs_active_space'):
        db.migration(admin, m, root)
    meta = lambda who=ME: json.loads(admin.q(f"select meta from public.profiles where id='{who}'"))
    # The public page's own gate (lib/spotlight/data.ts): the handle answers only while meta.spotlight.published is true.
    public = lambda: [r[0] for r in admin.rows("select handle from public.profiles where meta->'spotlight'->>'published' = 'true' order by handle")]
    space_live = lambda: admin.q(f"select preferences->'spotlight'->>'published' from public.spaces where id='{SPACE}'")
    def reset():
        admin.q('delete from public.profiles; delete from public.spaces')
        live = {'spotlight': {'enabled': True, 'published': True}, 'practiceStreak': {'count': 3}}
        admin.q(f"insert into public.profiles (id, auth_user_id, handle, meta) values ('{ME}', '{ME_AUTH}', 'local-member', {lit(live)}), ('{OTHER}', '{OTHER_AUTH}', 'second-member', {lit(live)})")
        admin.q(f"insert into public.spaces (id, preferences) values ('{SPACE}', {lit({'spotlight': {'published': True, 'look': 'story'}})})")
    member(a, ME_AUTH); member(b, ME_AUTH)   # one member, two tabs

    for draft in DRAFTS:
        for order in ('unpublish first', 'draft first'):
            reset()
            if order == 'unpublish first': waits(a, b, path(ME, {'published': False}), draft)
            else: waits(b, a, draft, path(ME, {'published': False}))
            assert meta()['spotlight']['published'] is False and meta()['spotlight']['enabled'] is True, (order, meta())
            assert public() == ['second-member'], (order, public())
            assert meta()['practiceStreak'] == {'count': 3} and space_live() == 'true'
    print('ok: personal: every stale draft save, before or after the unpublish, leaves the page withdrawn; both changes are kept')

    reset(); a.q(path(ME, {'published': False}))
    for _ in range(2):
        for draft in DRAFTS: b.q(draft)
    assert public() == ['second-member'] and 'spotlightPage' in meta() and meta()['spotlight']['theme'] == {'accent': 'dawn'}
    print('ok: personal: the stale tab saving every draft twice still leaves it withdrawn')

    reset(); waits(a, b, path(ME, {'published': False}), path(ME, {'enabled': True}))
    assert public() == ['second-member']
    reset(); a.q(path(ME, {'enabled': False, 'published': False})); b.q(path(ME, {'theme': {'accent': 'dawn'}}))
    assert meta()['spotlight'] == {'enabled': False, 'published': False, 'theme': {'accent': 'dawn'}} and public() == ['second-member']
    print('ok: personal: turning Spotlight on again in the stale tab, or saving after it was switched off, publishes nothing')

    reset(); a.q(path(ME, {'published': False})); a.q(path(ME, {'published': False})); b.q(path(ME, {'published': True}))
    assert public() == ['local-member', 'second-member']
    print('ok: personal: unpublish twice is one state, and only the publish switch itself puts the page back')

    # Personal and Space are separate switches on separate rows.
    reset(); a.q(path(ME, {'published': False}))
    assert public() == ['second-member'] and space_live() == 'true'
    reset(); admin.q('set role service_role'); admin.q(space({'published': False})); admin.q('reset role')
    assert public() == ['local-member', 'second-member'] and space_live() == 'false'
    admin.q('set role service_role'); admin.q(space({'layout': {'rows': []}})); admin.q('reset role')   # the stale Space tab
    assert space_live() == 'false' and public() == ['local-member', 'second-member']
    print('ok: unpublishing the personal page leaves the Space page live, and the other way round; a stale Space draft republishes nothing')

    # Another member, a signed-out caller, and a member reaching for the Space.
    reset(); member(b, OTHER_AUTH)
    for sql in (path(ME, {'published': False}), path(ME, {'published': True}), DRAFTS[0]): b.q(sql, expect='42501')
    b.q(space({'published': False}), expect='42501')
    b.q(path(OTHER, {'published': False})); assert public() == ['local-member']
    b.q("select set_config('request.jwt.claim.sub', '', false)")   # the session ended
    b.q(path(OTHER, {'published': True}), expect='42501'); assert public() == ['local-member']
    b.q('reset role; set role anon'); b.q(path(ME, {'published': False}), expect='42501')
    print('ok: another member, an ended session and anon cannot publish or unpublish a page that is not theirs, nor touch the Space')
print('PASS')
