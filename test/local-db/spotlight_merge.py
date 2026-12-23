"""merge_space_spotlight on a real, disposable PostgreSQL 17: the lost unpublish, then the fix, with two sessions.
run: PGFIX_DIR=<path-b>/bin python3 test/local-db/spotlight_merge.py
"""
import json, os, sys, threading, time
from pathlib import Path
root = Path(__file__).resolve().parents[2]
if not os.path.exists(os.path.join(os.environ.get('PGFIX_DIR', ''), 'pgfix.py')):
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, os.environ['PGFIX_DIR'])
import pgfix
A, B = '00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-00000000000b'
LAYOUT = {'rows': [{'id': 'r0', 'columns': 1, 'cells': [['links']]}]}
lit = lambda v: "'" + json.dumps(v).replace("'", "''") + "'::jsonb"
merge = lambda space, patch: f"select public.merge_space_spotlight('{space}', {lit(patch)})"
active = lambda space, patch: f"select public.merge_active_space_spotlight('{space}', {lit(patch)})"

def race(first, second, sql1, sql2):
    """second starts while first holds the row in an open transaction, and must wait for its commit"""
    first.q('begin'); out = [first.q(sql1)]
    t = threading.Thread(target=lambda: out.append(second.q(sql2))); t.start()
    time.sleep(.4); assert t.is_alive(), 'the second save did not wait for the row lock'
    first.q('commit'); t.join(10); assert not t.is_alive()
    return [json.loads(x) for x in out]

with pgfix.database() as db:
    a, b = db.client(), db.client()
    a.q("create table public.spaces (id uuid primary key, preferences jsonb, status text not null default 'active')")
    db.migration(a, 'set_space_preferences', root)
    db.migration(a, 'merge_space_spotlight', root); db.migration(a, 'merge_space_spotlight', root)  # idempotent
    for _ in range(2): db.migration(a, 'spotlight_save_needs_active_space', root)  # idempotent
    node = lambda s=A: json.loads(a.q(f"select preferences->'spotlight' from public.spaces where id='{s}'"))
    def reset(spotlight):
        a.q('delete from public.spaces')
        prefs = {'theme': 'classic', 'websiteEditor': {'revision': 7}, 'spotlight': spotlight}
        for s in (A, B): a.q(f"insert into public.spaces (id, preferences) values ('{s}', {lit(prefs)})")
    live = {'published': True, 'look': 'story'}

    # The defect, on the write in use today: a tab that read the page as live saves it after an unpublish.
    reset(live); stale = node()
    a.q(f"select public.set_space_preferences('{A}', {lit({'spotlight': {**live, 'published': False}})})")
    b.q(f"select public.set_space_preferences('{A}', {lit({'spotlight': {**stale, 'layout': LAYOUT}})})")
    assert node()['published'] is True
    print('reproduced: whole-node write republishes an unpublished page')

    for name, (one, two) in {'unpublish then autosave': ({'published': False}, {'layout': LAYOUT}),
                             'autosave then unpublish': ({'layout': LAYOUT}, {'published': False})}.items():
        reset(live); race(a, b, merge(A, one), merge(A, two))
        assert node() == {'published': False, 'look': 'story', 'layout': LAYOUT}, node()
        assert node(B) == live
        print('ok:', name, 'keeps both changes; the other Space is untouched')

    reset({'published': False}); r = race(a, b, merge(A, {'published': True}), merge(A, {'published': True}))
    assert [x['was_published'] for x in r] == [False, True] and node() == {'published': True}
    print('ok: two publishes at once converge, and exactly one is the transition')

    keep = {**live, 'layout': LAYOUT}; reset(keep)
    for p in (False, True): a.q(merge(A, {'published': p}))
    assert node() == keep
    print('ok: unpublish then republish restores the same page')
    a.q(merge(A, {'layout': None, 'look': None})); assert node() == {'published': True}
    rest = json.loads(a.q(f"select preferences - 'spotlight' from public.spaces where id='{A}'"))
    assert rest == {'theme': 'classic', 'websiteEditor': {'revision': 7}}
    print('ok: null deletes a field; every other preference is untouched')

    for prefs in ('null', "'[]'", "'{\"spotlight\": 3}'"):
        a.q(f"update public.spaces set preferences={prefs} where id='{A}'")
        assert json.loads(a.q(merge(A, {'look': 'story'})))['was_published'] is False
        assert node() == {'published': False, 'look': 'story'}
    print('ok: an empty or malformed node reads as hidden')
    for bad in ({'published': None}, {'published': 'true'}, {'theme': 'x'}): a.q(merge(A, bad), expect='22023')
    assert a.q(merge('00000000-0000-4000-8000-0000000000ff', {'published': True})) is None
    for role in ('anon', 'authenticated'):
        a.q(f'set role {role}'); a.q(merge(A, {'published': True}), expect='42501'); a.q('reset role')
    print('ok: bad fields refused, unknown Space is null, anon and authenticated cannot call it')
    # A Space that is suspended or archived takes no Spotlight save, from either session, and its page stays as it was.
    for status in ('suspended', 'archived'):
        reset(live); a.q(f"update public.spaces set status='{status}' where id='{A}'")
        for c in (a, b):
            for patch in ({'published': False}, {'published': True}, {'layout': LAYOUT}, {'look': None}):
                assert c.q(active(A, patch)) is None, (status, patch)
        assert node() == live, node()
        assert json.loads(b.q(active(B, {'look': 'grid'})))['was_published'] is True and node(B) == {**live, 'look': 'grid'}
    print('ok: a suspended or archived Space refuses every save twice from two sessions; the active Space still saves')

    # The suspension lands while a save is on its way: the save waits for the row, then is refused.
    reset(live); a.q('begin'); a.q(f"update public.spaces set status='suspended' where id='{A}'")
    out = []; t = threading.Thread(target=lambda: out.append(b.q(active(A, {'layout': LAYOUT})))); t.start()
    time.sleep(.4); assert t.is_alive(), 'the save did not wait for the suspension'
    a.q('commit'); t.join(10); assert out == [None] and node() == live, (out, node())
    a.q(f"update public.spaces set status='active' where id='{A}'")
    assert json.loads(b.q(active(A, {'layout': LAYOUT})))['was_published'] is True and node() == {**live, 'layout': LAYOUT}
    print('ok: a save racing a suspension is refused; once the Space is active again the same save lands')
    reset({'published': False}); r = race(a, b, active(A, {'published': True}), active(A, {'published': True}))
    assert [x['was_published'] for x in r] == [False, True] and node() == {'published': True}
    reset(live); race(a, b, active(A, {'published': False}), active(A, {'layout': LAYOUT}))
    assert node() == {'published': False, 'look': 'story', 'layout': LAYOUT} and node(B) == live
    assert a.q(active('00000000-0000-4000-8000-0000000000ff', {'published': True})) is None
    a.q(active(A, {'theme': 'x'}), expect='22023')
    for role in ('anon', 'authenticated'):
        a.q(f'set role {role}'); a.q(active(A, {'published': True}), expect='42501'); a.q('reset role')
    a.q('grant select, update on public.spaces to service_role'); a.q('set role service_role')
    assert json.loads(a.q(active(A, {'look': 'grid'})))['was_published'] is False; a.q('reset role')
    print('ok: through the active-only door two publishes count one transition, an unpublish survives an autosave, and only service_role may call it')
print('PASS')
