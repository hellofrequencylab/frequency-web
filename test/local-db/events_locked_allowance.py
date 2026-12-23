"""Event allowances counted and written under one lock, raced on a real disposable PostgreSQL.

  PGFIX_DIR=<folder with pgfix.py> python3 test/local-db/events_locked_allowance.py

The rules are the repo's own migrations. The calls are the ones lib/events/locked-allowance.ts sends:
  create()  events_create_within_allowance, on the server role
  yes()     event_rsvp_within_guest_allowance, on the member's own session
The limits are passed in, as the app passes them. No number here is a plan's number except the
100 guests used for the boundary. Synthetic people only. Nothing contacts a network.
"""
import json
import threading

from events_fixture import ROOT, auth_id, build, event, member, people, pgfix, profile_id, server

NEW = 'events_locked_allowance'
ROUNDS = 25
SPACE_A = '00000000-0000-4000-c000-000000000001'
SPACE_B = '00000000-0000-4000-c000-000000000002'
SOON = "now() + interval '10 days'"


def ok(label): print('PASS', label)


def race(*jobs):
    gate, errors = threading.Barrier(len(jobs)), []

    def run(job):
        try:
            gate.wait()
            job()
        except BaseException as e:  # noqa: BLE001 - reported below, never swallowed
            errors.append(e)
    ts = [threading.Thread(target=run, args=(j,)) for j in jobs]
    [t.start() for t in ts]
    [t.join() for t in ts]
    if errors:
        raise errors[0]


def lit(v): return 'null' if v is None else "'" + str(v).replace("'", "''") + "'"


def rows_for(host, space, slugs, when='2099-01-01T19:00:00Z', **more):
    out = []
    for slug in slugs:
        r = {'title': 'Sample Studio night', 'slug': slug, 'scope_type': 'public', 'starts_at': when,
             'host_id': profile_id(host), **more}
        if space:
            r['host_space_id'] = space
        out.append(r)
    return out


def create(s, host, space, limit, key, rows, expect=None):
    r = s.q(f"select events_create_within_allowance('{profile_id(host)}', {lit(space)}, "
            f"{'null' if limit is None else limit}, {lit(key)}, {lit(json.dumps(rows))}::jsonb)", expect=expect)
    return r if expect else json.loads(r)


def seed(c, host, space, n, tag, starts=SOON, **cols):
    for i in range(n):
        event(c, f'{tag}-{i}', 'null', starts, host_id=lit(profile_id(host)),
              host_space_id=lit(space) if space else 'null', **cols)


def space_count(c, space): return int(c.q(f"select count(*) from events where host_space_id='{space}'"))
def host_count(c, n): return int(c.q(f"select count(*) from events where host_id='{profile_id(n)}' and host_space_id is null"))


def as_member(c, n): c.q(f"select set_config('request.jwt.claim.sub', '{auth_id(n)}', false)")


def yes(c, ev, limit, pending=False, expect=None):
    r = c.q(f"select event_rsvp_within_guest_allowance('{ev}', {'null' if limit is None else limit}, {str(pending).lower()})",
            expect=expect)
    return r if expect else json.loads(r)


def stored(s, ev, n): return s.q(f"select status from event_rsvps where event_id='{ev}' and profile_id='{profile_id(n)}'")
def going(s, ev): return int(s.q(f"select count(*) from event_rsvps where event_id='{ev}' and status='going'"))
def waiting(s, ev): return int(s.q(f"select count(*) from event_rsvps where event_id='{ev}' and status='waitlist'"))


with pgfix.database() as db:
    c = build(db, ['event_waitlist_order_and_reminder_reset'])
    # Columns the product's events table has and the shared stub leaves out.
    c.q("alter table public.events add column host_space_id uuid, add column parent_event_id uuid, "
        "add column recurrence_type text not null default 'none', add column created_at timestamptz not null default now()")
    db.migration(c, NEW, ROOT)
    db.migration(c, NEW, ROOT)  # a second run changes nothing
    c.q('grant all on all tables in schema public to service_role; grant select on public.events to authenticated')
    people(c, 110)
    s, s2 = server(db), server(db)
    m1, m2 = member(db, 1), member(db, 2)

    # ── Creating events on a Space ───────────────────────────────────────────────────────────────
    # First, today's path: count in one request, insert in the next. Both requests read four.
    count = f"select count(*) from events where host_space_id='{SPACE_B}' and removed_at is null and starts_at >= now()"
    seed(c, 1, SPACE_B, 4, 'unlocked')
    seen = [int(s.q(count)), int(s2.q(count))]
    for k, x in enumerate((s, s2)):
        if seen[k] < 5:
            event(x, f'unlocked-extra-{k}', 'null', SOON, host_id=lit(profile_id(1)), host_space_id=lit(SPACE_B))
    assert space_count(c, SPACE_B) == 6
    c.q(f"delete from events where host_space_id='{SPACE_B}'")
    ok('without the lock, two requests that both count four both insert: six stand on a limit of five (the gap this closes)')

    for i in range(ROUNDS):
        space = f'00000000-0000-4000-c100-{i:012d}'
        seed(c, 1, space, 4, f'sp{i}')
        got = {}
        race(lambda: got.update(a=create(s, 1, space, 5, None, rows_for(1, space, [f'sp{i}-a']))),
             lambda: got.update(b=create(s2, 2, space, 5, None, rows_for(2, space, [f'sp{i}-b']))))
        assert sorted(v['status'] for v in got.values()) == ['created', 'over_allowance'], got
        assert space_count(c, space) == 5
    ok(f'two editors race for a Space\'s fifth upcoming event, {ROUNDS} rounds: one is created, one is refused, five stand')

    seed(c, 1, SPACE_A, 3, 'batch')
    before = c.q(f"select md5(string_agg(id::text || title || slug, ',' order by id)) from events where host_space_id='{SPACE_A}'")
    r = create(s, 1, SPACE_A, 5, None, rows_for(1, SPACE_A, ['b-1', 'b-2', 'b-3']))
    assert r == {'status': 'over_allowance', 'used': 3, 'wanted': 3}, r
    assert space_count(c, SPACE_A) == 3
    r = create(s, 1, SPACE_A, 5, None, rows_for(1, SPACE_A, ['b-1', 'b-2']))
    assert r['status'] == 'created' and len(r['ids']) == 2 and space_count(c, SPACE_A) == 5
    ok('a set of three with two places left writes none of them; a set of two then fills the Space exactly')

    # A Space's meter is its own.
    seed(c, 1, SPACE_B, 1, 'other')
    assert create(s, 1, SPACE_A, 5, None, rows_for(1, SPACE_A, ['a-full']))['status'] == 'over_allowance'
    assert create(s, 1, SPACE_B, 5, None, rows_for(1, SPACE_B, ['b-room']))['status'] == 'created'
    s.q('begin')
    assert create(s, 1, SPACE_A, None, None, rows_for(1, SPACE_A, ['a-held']))['status'] == 'created'
    assert create(s2, 1, SPACE_B, 5, None, rows_for(1, SPACE_B, ['b-not-waiting']))['status'] == 'created'
    s.q('rollback')
    assert space_count(c, SPACE_A) == 5 and space_count(c, SPACE_B) == 3
    ok('a full Space does not stop a second Space, and one Space\'s open write does not make the other wait')

    # What does not count: past, cancelled and removed events.
    seed(c, 1, SPACE_B, 2, 'past', "now() - interval '1 day'")
    seed(c, 1, SPACE_B, 2, 'cancelled', SOON, is_cancelled='true')
    seed(c, 1, SPACE_B, 2, 'removed', SOON, removed_at='now()')
    r = create(s, 1, SPACE_B, 5, None, rows_for(1, SPACE_B, ['b-4', 'b-5']))
    assert r['status'] == 'created', r
    assert create(s, 1, SPACE_B, 5, None, rows_for(1, SPACE_B, ['b-6'])) == {'status': 'over_allowance', 'used': 5, 'wanted': 1}
    ok('past, cancelled and removed events leave their places free: 4, 5 are created and 6 is refused')

    # Failure rolls everything back and frees the lock.
    r = create(s, 1, SPACE_A, None, 'key-fails', rows_for(1, SPACE_A, ['fresh-slug', 'b-1']), expect='23505')
    assert space_count(c, SPACE_A) == 5 and c.q("select count(*) from events where slug='fresh-slug'") == '0'
    assert c.q("select count(*) from event_create_requests where request_key='key-fails'") == '0'
    r = create(s2, 1, SPACE_A, None, 'key-fails', rows_for(1, SPACE_A, ['fresh-slug']))
    assert r['status'] == 'created'
    ok('a set whose second row cannot be written leaves no row and no request behind, and the next call goes through')

    # The same request again.
    c.q(f"delete from events where host_space_id='{SPACE_A}' and slug='fresh-slug'")
    first = create(s, 1, SPACE_A, 6, 'key-1', rows_for(1, SPACE_A, ['retry-1']))
    again = create(s, 1, SPACE_A, 6, 'key-1', rows_for(1, SPACE_A, ['retry-1-second-slug']))
    assert first['status'] == 'created' and again == {'status': 'replayed', 'ids': first['ids']}, (first, again)
    assert space_count(c, SPACE_A) == 6 and c.q("select count(*) from events where slug='retry-1-second-slug'") == '0'
    assert create(s, 2, SPACE_A, 9, 'key-1', rows_for(2, SPACE_A, ['thief'])) == {'status': 'key_taken'}
    for i in range(ROUNDS):
        space = f'00000000-0000-4000-c200-{i:012d}'
        got = {}
        race(lambda: got.update(a=create(s, 1, space, 1, f'both-{i}', rows_for(1, space, [f'both-{i}-a']))),
             lambda: got.update(b=create(s2, 1, space, 1, f'both-{i}', rows_for(1, space, [f'both-{i}-b']))))
        assert sorted(v['status'] for v in got.values()) == ['created', 'replayed'], got
        assert got['a']['ids'] == got['b']['ids'] and space_count(c, space) == 1
    ok(f'a retry with the same key returns the first event, even at the limit; sent twice at once, {ROUNDS} rounds: one event')

    # After a downgrade: over the new number, nothing already there is touched.
    r = create(s, 1, SPACE_A, 4, None, rows_for(1, SPACE_A, ['after-downgrade']))
    assert r == {'status': 'over_allowance', 'used': 6, 'wanted': 1}, r
    kept = c.q(f"select md5(string_agg(id::text || title || slug, ',' order by id)) from events "
               f"where host_space_id='{SPACE_A}' and slug like 'batch-%'")
    assert kept == before and space_count(c, SPACE_A) == 6
    assert c.q(f"select count(*) from events where host_space_id='{SPACE_A}' and (removed_at is not null or is_cancelled)") == '0'
    assert create(s, 1, SPACE_A, None, None, rows_for(1, SPACE_A, ['no-limit']))['status'] == 'created'
    ok('a Space holding six on a new limit of four keeps all six unchanged and is refused only the next; no limit writes')

    # ── A member's personal events ───────────────────────────────────────────────────────────────
    for limit in (1, 2, 3):
        host = 10 + limit
        results = [create(s, host, None, limit, None, rows_for(host, None, [f'p{limit}-{k}']))['status'] for k in range(limit + 1)]
        assert results == ['created'] * limit + ['over_allowance'], (limit, results)
        assert host_count(c, host) == limit
    ok('personal events at a limit of 1, 2 and 3: each one up to the limit is created and the next is refused')

    for i in range(ROUNDS):
        host = 20 + i
        seed(c, host, None, 1, f'pr{i}')
        got = {}
        race(lambda: got.update(a=create(s, host, None, 2, None, rows_for(host, None, [f'pr{i}-a']))),
             lambda: got.update(b=create(s2, host, None, 2, None, rows_for(host, None, [f'pr{i}-b']))))
        assert sorted(v['status'] for v in got.values()) == ['created', 'over_allowance'], got
        assert host_count(c, host) == 2
    ok(f'one member on two devices races for their second personal event, {ROUNDS} rounds: one is created')

    # A series is one gathering. Space-hosted events are not the member's.
    anchor = event(c, 'weekly-anchor', 'null', SOON, host_id=lit(profile_id(50)), recurrence_type="'weekly'")
    for k in range(4):
        event(c, f'weekly-{k}', 'null', f"now() + interval '{17 + 7 * k} days'", host_id=lit(profile_id(50)), parent_event_id=lit(anchor))
    seed(c, 50, SPACE_B, 3, 'm50-space')
    r = create(s, 50, None, 2, None, rows_for(50, None, ['m50-more-1', 'm50-more-2'], parent_event_id=anchor))
    assert r['status'] == 'created', r  # two more dates of the series already counted cost nothing
    assert create(s, 50, None, 2, None, rows_for(50, None, ['m50-second']))['status'] == 'created'
    assert create(s, 50, None, 2, None, rows_for(50, None, ['m50-third'])) == {'status': 'over_allowance', 'used': 2, 'wanted': 1}
    ok('a weekly series of seven dates counts once, and events the member hosts for a Space are not counted')

    # Still ahead by the real instant: starts_at holds the wall clock of the event's own zone.
    event(c, 'la-tonight', 'null', "now() - interval '3 hours'", host_id=lit(profile_id(51)), time_zone="'America/Los_Angeles'")
    event(c, 'sydney-earlier', 'null', "now() + interval '3 hours'", host_id=lit(profile_id(51)), time_zone="'Australia/Sydney'")
    event(c, 'no-such-zone', 'null', "now() - interval '3 hours'", host_id=lit(profile_id(51)), time_zone="'Not/AZone'")
    r = create(s, 51, None, 2, None, rows_for(51, None, ['m51-x']))
    assert r == {'status': 'over_allowance', 'used': 2, 'wanted': 1}, r
    ok('a Los Angeles evening still counts, a Sydney morning already begun does not, an unknown zone reads as Los Angeles')

    # What the function refuses outright, and who may call it.
    create(s, 1, SPACE_A, None, None, rows_for(2, SPACE_A, ['wrong-host']), expect='22023')
    create(s, 1, SPACE_A, None, None, rows_for(1, SPACE_B, ['wrong-space']), expect='22023')
    create(s, 1, None, None, None, rows_for(1, SPACE_A, ['space-row-on-member-meter']), expect='22023')
    create(s, 1, SPACE_A, None, None, rows_for(1, SPACE_A, ['bad-col'], no_such_column='x'), expect='22023')
    create(s, 1, SPACE_A, None, None, [], expect='22023')
    create(m1, 1, None, None, None, rows_for(1, None, ['member-calls']), expect='42501')
    m1.q('select count(*) from event_create_requests', expect='42501')
    made = create(s, 1, SPACE_B, None, None, rows_for(1, SPACE_B, ['defaults-kept']))
    assert c.rows(f"select status, visibility, id is not null from events where slug='defaults-kept'") == [('published', 'public', 't')]
    assert c.q("select id from events where slug='defaults-kept'") == made['ids'][0]
    ok('a row for another host, another Space or an unknown column is refused; a member cannot call it; defaults are kept')

    # ── Guests per event ─────────────────────────────────────────────────────────────────────────
    walker = db.client()
    walker.q('set role authenticated')
    big = event(c, 'hundred', 'null')
    for n in range(1, 100):
        as_member(walker, n)
        r = yes(walker, big, 100)
        assert r == {'status': 'going', 'replayed': False}, (n, r)
    as_member(walker, 100)
    assert yes(walker, big, 100)['status'] == 'going'
    as_member(walker, 101)
    assert yes(walker, big, 100) == {'status': 'waitlist', 'replayed': False}
    assert (going(s, big), waiting(s, big)) == (100, 1)
    assert s.q(f"select waitlisted_at is not null from event_rsvps where event_id='{big}' and profile_id='{profile_id(101)}'") == 't'
    ok('guest 100 is going and guest 101 lands on the waitlist with a place in the queue')

    assert yes(walker, big, 100) == {'status': 'waitlist', 'replayed': True}
    as_member(walker, 100)
    assert yes(walker, big, 100) == {'status': 'going', 'replayed': True}
    assert s.q(f"select count(*) from event_rsvps where event_id='{big}'") == '101'
    ok('the same yes sent again changes nothing and adds no row')

    for i in range(ROUNDS):
        ev = event(c, f'last-guest-{i}', 'null')
        for n in (3, 4):
            as_member(walker, n)
            yes(walker, ev, 3)
        got = {}
        race(lambda: got.update(a=yes(m1, ev, 3)['status']), lambda: got.update(b=yes(m2, ev, 3)['status']))
        assert sorted(got.values()) == ['going', 'waitlist'], got
        assert (going(s, ev), waiting(s, ev)) == (3, 1)
    ok(f'two members race for the last guest place, {ROUNDS} rounds: one is going, one is on the waitlist')

    for i in range(ROUNDS):
        ev = event(c, f'same-member-{i}', 'null')
        m1_phone = m2
        as_member(m1_phone, 1)
        got = {}
        race(lambda: got.update(a=yes(m1, ev, 5)), lambda: got.update(b=yes(m1_phone, ev, 5)))
        assert sorted(v['replayed'] for v in got.values()) == [False, True], got
        assert s.q(f"select count(*) from event_rsvps where event_id='{ev}'") == '1'
    as_member(m2, 2)
    ok(f'one member says yes from two devices at once, {ROUNDS} rounds: one seat, the other call is a replay')

    # Writes that do not come through the function still race safely for a room's last seat.
    for i in range(ROUNDS):
        ev = event(c, f'plain-race-{i}', 1)
        race(lambda: m1.q(f"insert into event_rsvps (event_id,profile_id,status) values ('{ev}','{profile_id(1)}','going')"),
             lambda: yes(m2, ev, 50))
        assert (going(s, ev), waiting(s, ev)) == (1, 1)
    ok(f'a plain write and a locked yes race for a one-seat room, {ROUNDS} rounds: one seat, one waitlist, no deadlock')

    # A room smaller than the allowance: the room decides. A re-join over the limit waits.
    small = event(c, 'small-room', 1)
    assert yes(m1, small, 100)['status'] == 'going' and yes(m2, small, 100)['status'] == 'waitlist'
    rejoin = event(c, 'rejoin', 'null')
    assert yes(m1, rejoin, 1)['status'] == 'going'
    m2.q(f"insert into event_rsvps (event_id,profile_id,status) values ('{rejoin}','{profile_id(2)}','maybe')")
    assert yes(m2, rejoin, 1) == {'status': 'waitlist', 'replayed': False}
    ok('a full room still decides first, and a maybe that turns into a yes past the limit waits')

    # After a downgrade: more people going than the new number. Nobody is moved.
    down = event(c, 'downgraded', 'null')
    for n in range(1, 6):
        as_member(walker, n)
        yes(walker, down, None)
    as_member(walker, 6)
    assert yes(walker, down, 3)['status'] == 'waitlist'
    assert [stored(s, down, n) for n in range(1, 7)] == ['going'] * 5 + ['waitlist']
    m1.q(f"update event_rsvps set plus_ones=1 where event_id='{down}' and profile_id='{profile_id(1)}'")
    assert stored(s, down, 1) == 'going'
    ok('five going on a new limit of three: all five stay going, the sixth waits, and an edit by one of the five moves nobody')

    # Failure rolls back, and the limit never outlives its transaction.
    gated = event(c, 'gated', 'null', rsvp_requires_approval='true')
    yes(m1, gated, 1, pending=False, expect='42501')  # the member write guard refuses an unrequested seat
    assert s.q(f"select count(*) from event_rsvps where event_id='{gated}'") == '0'
    assert yes(m1, gated, 1, pending=True)['status'] == 'going'
    assert s.q(f"select approval_status from event_rsvps where event_id='{gated}'") == 'pending'
    yes(m1, '00000000-0000-4000-d000-000000000000', 1, expect='42501')  # no such event
    assert m1.q("select coalesce(current_setting('frequency.event_guest_limit', true), '')") == ''
    plain = event(c, 'plain-write', 'null')
    yes(m1, plain, 1)
    m2.q(f"insert into event_rsvps (event_id,profile_id,status) values ('{plain}','{profile_id(2)}','going')")
    assert stored(s, plain, 2) == 'going'
    ok('a refused yes leaves no row, the limit is gone when its call ends, and a write outside the function is as before')

    anon = db.client()
    anon.q('set role anon')
    yes(anon, plain, 1, expect='42501')
    stranger = db.client()
    stranger.q("set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-999999999999', false)")
    yes(stranger, plain, 1, expect='42501')
    m1.q('select enforce_event_guest_allowance()', expect='42501')
    ok('a signed-out caller and an account with no profile are refused, and the trigger function is not callable')

print('ALL PASS')
