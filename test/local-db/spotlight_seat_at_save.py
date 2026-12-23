"""merge_seated_space_spotlight on a real, disposable PostgreSQL 17: a seat that ends while a save is on its way.
Two or three sessions, a second Space, a suspended Space. Every name is invented.
run: PGFIX_DIR=<path-b>/bin python3 test/local-db/spotlight_seat_at_save.py
"""
import json, os, sys, threading, time
from pathlib import Path
root = Path(__file__).resolve().parents[2]
if not os.path.exists(os.path.join(os.environ.get('PGFIX_DIR', ''), 'pgfix.py')):
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, os.environ['PGFIX_DIR'])
import pgfix

u = lambda n: f'00000000-0000-4000-8000-{n:012x}'
A, B, PARENT = u(0xa), u(0xb), u(0xc)                     # Sample Studio, Second Studio, a Network parent
OWNER, EDITOR, OTHER, STAFF, CENTRAL, NOBODY = (u(n) for n in range(1, 7))
LAYOUT = {'rows': [{'id': 'r0', 'columns': 1, 'cells': [['links']]}]}
LIVE = {'published': True, 'look': 'story'}
REFUSED = {'refused': 'seat'}
lit = lambda v: "'" + json.dumps(v).replace("'", "''") + "'::jsonb"
save = lambda actor, space, patch: f"select public.merge_seated_space_spotlight('{actor}', '{space}', {lit(patch)})"
n = [0]
def ok(label):
    n[0] += 1; print('ok:', label)

with pgfix.database() as db:
    a, b, c = db.client(), db.client(), db.client()
    a.q("""create table public.profiles (id uuid primary key, web_role text not null default 'none');
           create table public.spaces (id uuid primary key, preferences jsonb, status text not null default 'active',
             owner_profile_id uuid, parent_id uuid, plan text, type text);
           create table public.space_members (space_id uuid not null, profile_id uuid not null, role text not null,
             status text not null default 'active', unique (space_id, profile_id));
           create table public.network_central_admins (parent_space_id uuid not null, profile_id uuid not null,
             primary key (parent_space_id, profile_id));""")
    db.migration(a, 'merge_space_spotlight', root)
    db.migration(a, 'spotlight_save_needs_active_space', root)
    try: a.q(save(OWNER, A, {'look': 'grid'})); sys.exit('the function exists before its migration: the proof below would prove nothing')
    except AssertionError as e: assert str(e).startswith('42883'), e
    for _ in range(2): db.migration(a, 'spotlight_save_needs_current_seat', root)  # idempotent
    ok('the function is missing before the migration, and the migration runs twice')

    node = lambda s=A: json.loads(a.q(f"select preferences->'spotlight' from public.spaces where id='{s}'"))
    ask = lambda cl, actor, space, patch: (lambda r: None if r is None else json.loads(r))(cl.q(save(actor, space, patch)))
    def reset():
        for t in ('network_central_admins', 'space_members', 'spaces', 'profiles'): a.q(f'delete from public.{t}')
        for p in (OWNER, EDITOR, OTHER, CENTRAL, NOBODY): a.q(f"insert into public.profiles (id) values ('{p}')")
        a.q(f"insert into public.profiles (id, web_role) values ('{STAFF}', 'janitor')")
        prefs = lit({'theme': 'classic', 'spotlight': LIVE})
        a.q(f"insert into public.spaces (id, preferences, owner_profile_id, plan, type) values ('{PARENT}', {prefs}, '{OWNER}', 'network', 'business')")
        a.q(f"insert into public.spaces (id, preferences, owner_profile_id, parent_id, plan, type) values ('{A}', {prefs}, '{OWNER}', '{PARENT}', 'business', 'business')")
        a.q(f"insert into public.spaces (id, preferences, owner_profile_id, plan, type) values ('{B}', {prefs}, '{OTHER}', 'business', 'business')")
        seat(A, EDITOR, 'editor'); seat(B, EDITOR, 'viewer')
    def seat(space, who, role, status='active'):
        a.q(f"""insert into public.space_members (space_id, profile_id, role, status) values ('{space}', '{who}', '{role}', '{status}')
                on conflict (space_id, profile_id) do update set role = excluded.role, status = excluded.status""")
    def behind(holder, hold_sql, waiter, waiter_sql, finish='commit'):
        """waiter starts while holder has an open transaction, must wait for it, and answers after it ends"""
        holder.q('begin'); holder.q(hold_sql); out = []
        t = threading.Thread(target=lambda: out.append(waiter.q(waiter_sql))); t.start()
        time.sleep(.4); assert t.is_alive(), 'the save did not wait'
        holder.q(finish); t.join(10); assert not t.is_alive()
        return None if out[0] is None else json.loads(out[0])

    # 1. Who may write, asked of the database alone.
    reset()
    for who in (OWNER, EDITOR, STAFF):
        assert ask(b, who, A, {'look': 'grid'}) == {'was_published': True}, who
    for role in ('moderator', 'admin'):
        seat(A, NOBODY, role); assert ask(b, NOBODY, A, {'look': 'grid'}) == {'was_published': True}, role
    for role, status in (('viewer', 'active'), ('editor', 'suspended'), ('admin', 'invited')):
        seat(A, NOBODY, role, status); assert ask(b, NOBODY, A, {'published': False}) == REFUSED, (role, status)
    a.q(f"delete from public.space_members where profile_id='{NOBODY}'")
    assert ask(b, NOBODY, A, {'published': False}) == REFUSED and ask(b, OTHER, A, {'published': False}) == REFUSED
    assert node() == {**LIVE, 'look': 'grid'}
    ok('owner, editor, moderator, admin and platform staff save; a viewer, a suspended or invited seat and a stranger are refused and nothing is stored')

    # 2. A second Space: an editor of one is not an editor of the other, in either direction.
    assert ask(b, EDITOR, B, {'published': False}) == REFUSED and ask(c, OWNER, B, {'published': False}) == REFUSED
    assert ask(c, OTHER, B, {'look': 'grid'}) == {'was_published': True} and node(B) == {**LIVE, 'look': 'grid'}
    ok('an editor of Sample Studio who only views Second Studio cannot save there; its own owner can')

    # 3. A Network central admin reaches a chapter only while still an active admin of the parent.
    a.q(f"insert into public.network_central_admins (parent_space_id, profile_id) values ('{PARENT}', '{CENTRAL}')")
    assert ask(b, CENTRAL, A, {'look': 'story'}) == REFUSED
    seat(PARENT, CENTRAL, 'admin'); assert ask(b, CENTRAL, A, {'look': 'story'}) == {'was_published': True}
    assert ask(b, CENTRAL, B, {'look': 'story'}) == REFUSED          # Second Studio is not a chapter of that parent
    seat(PARENT, CENTRAL, 'editor'); assert ask(b, CENTRAL, A, {'published': False}) == REFUSED
    ok('a central admin saves a chapter page only while an active admin of the parent, and never another Space')

    # 4. THE RACE. The seat is removed in an open transaction; the save waits for it and is refused.
    for label, revoke in {'removed': f"delete from public.space_members where space_id='{A}' and profile_id='{EDITOR}'",
                          'demoted to viewer': f"update public.space_members set role='viewer' where space_id='{A}' and profile_id='{EDITOR}'",
                          'suspended': f"update public.space_members set status='suspended' where space_id='{A}' and profile_id='{EDITOR}'"}.items():
        reset()
        assert behind(a, revoke, b, save(EDITOR, A, {'published': False, 'layout': LAYOUT})) == REFUSED, label
        assert node() == LIVE and node(B) == LIVE, label
        assert ask(c, EDITOR, A, {'layout': LAYOUT}) == REFUSED and node() == LIVE       # and again, from a third session
        assert ask(c, OWNER, A, {'layout': LAYOUT}) == {'was_published': True}           # the owner still saves
        ok(f'a seat {label} while the save is on its way: the save waits, is refused twice, and the page is as it was')

    # 5. The removal is rolled back: the same waiting save lands.
    reset()
    got = behind(a, f"delete from public.space_members where space_id='{A}' and profile_id='{EDITOR}'", b, save(EDITOR, A, {'layout': LAYOUT}), finish='rollback')
    assert got == {'was_published': True} and node() == {**LIVE, 'layout': LAYOUT}
    ok('a removal that is rolled back leaves the seat, and the save that waited for it lands')

    # 6. Two saves in flight and a revoke between them, three sessions: the owner's save holds the Space row,
    #    the editor's save queues behind it, the removal commits meanwhile.
    reset(); a.q('begin'); assert json.loads(a.q(save(OWNER, A, {'look': 'grid'}))) == {'was_published': True}
    out = []; t = threading.Thread(target=lambda: out.append(b.q(save(EDITOR, A, {'published': False})))); t.start()
    time.sleep(.4); assert t.is_alive(), 'the second save did not wait for the Space row'
    c.q(f"delete from public.space_members where space_id='{A}' and profile_id='{EDITOR}'")   # does not wait: commits now
    a.q('commit'); t.join(10); assert json.loads(out[0]) == REFUSED, out
    assert node() == {**LIVE, 'look': 'grid'}
    ok('an editor save queued behind another save is refused when the seat was removed in between; the first save stands')

    # 7. Ownership moves while the old owner's save is on its way.
    reset()
    assert behind(a, f"update public.spaces set owner_profile_id='{OTHER}' where id='{A}'", b, save(OWNER, A, {'published': False})) == REFUSED
    assert node() == LIVE and ask(c, OTHER, A, {'look': 'grid'}) == {'was_published': True}
    ok('a Space handed to a new owner refuses the old owner save that was waiting, and takes the new owner save')

    # 8. A Space that is not active takes no save from anyone, seat or not, and a suspension in flight wins.
    for status in ('suspended', 'archived'):
        reset(); a.q(f"update public.spaces set status='{status}' where id='{A}'")
        for cl in (b, c):
            for who in (OWNER, EDITOR, STAFF, NOBODY): assert ask(cl, who, A, {'published': False}) is None, (status, who)
        assert node() == LIVE and ask(b, OTHER, B, {'look': 'grid'}) == {'was_published': True}
    reset()
    assert behind(a, f"update public.spaces set status='suspended' where id='{A}'", b, save(OWNER, A, {'layout': LAYOUT})) is None and node() == LIVE
    a.q(f"update public.spaces set status='active' where id='{A}'")
    assert ask(b, OWNER, A, {'layout': LAYOUT}) == {'was_published': True}
    ok('a suspended or archived Space refuses owner, editor and staff from two sessions; a suspension in flight wins; reinstated, the save lands')

    # 9. The merge underneath is unchanged: two tabs, two fields, both kept; two publishes count one transition.
    reset(); a.q('begin'); a.q(save(OWNER, A, {'published': False}))
    out = []; t = threading.Thread(target=lambda: out.append(b.q(save(EDITOR, A, {'layout': LAYOUT})))); t.start()
    time.sleep(.4); assert t.is_alive(); a.q('commit'); t.join(10)
    assert node() == {'published': False, 'look': 'story', 'layout': LAYOUT} and node(B) == LIVE
    r = [ask(a, OWNER, A, {'published': True}), ask(b, EDITOR, A, {'published': True})]
    assert [x['was_published'] for x in r] == [False, True]
    rest = json.loads(a.q(f"select preferences - 'spotlight' from public.spaces where id='{A}'")); assert rest == {'theme': 'classic'}
    ok('an unpublish survives an autosave from the other session, the same publish twice counts one transition, other preferences untouched')

    # 10. Arguments and grants.
    a.q(f"select public.merge_seated_space_spotlight(null, '{A}', {lit({'published': True})})", expect='22023')
    a.q(save(OWNER, A, {'theme': 'x'}), expect='22023')
    assert ask(a, OWNER, u(0xff), {'published': True}) is None
    for role in ('anon', 'authenticated'):
        a.q(f'set role {role}'); a.q(save(OWNER, A, {'published': True}), expect='42501'); a.q('reset role')
    a.q('grant select, update on public.spaces, public.space_members to service_role; grant select on public.profiles, public.network_central_admins to service_role')
    a.q('set role service_role')
    assert ask(a, EDITOR, A, {'look': 'grid'}) == {'was_published': True} and ask(a, NOBODY, A, {'look': 'grid'}) == REFUSED
    a.q('reset role')
    ok('no actor and a bad field are refused, an unknown Space is null, only service_role may call it')
print(f'PASS ({n[0]} checks)')
