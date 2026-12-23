"""The last seat, its cancellation and the waitlist, raced on a real disposable PostgreSQL.

  PGFIX_DIR=<folder with pgfix.py> python3 test/local-db/events_seat_races.py

The rules are the repo's own migrations. The statements are the ones the app sends:
  rsvp()     app/(main)/events/actions.ts setRsvpStatus, on the member's own session
  leave()    lib/events/leave-seat.ts, on the member's own session
  promote()  lib/events/capacity.ts promoteFromWaitlist, on the server role
Payments are rows written here. Nothing contacts Stripe, mail or any network.
"""
import threading
import time

from events_fixture import build, event, member, people, pgfix, profile_id, server

NEW = 'event_waitlist_order_and_reminder_reset'
ROUNDS = 25


def rsvp(c, ev, n, status='going', approval='none', expect=None):
    # The insert and its read-back, which is how the app learns what the capacity trigger decided.
    r = c.q(f"insert into event_rsvps (event_id,profile_id,status,approval_status) "
            f"values ('{ev}','{profile_id(n)}','{status}','{approval}')", expect=expect)
    return r if expect else c.q(f"select status from event_rsvps where event_id='{ev}' and profile_id='{profile_id(n)}'")


def row(c, ev, n):
    return c.rows(f"select id,status,approval_status from event_rsvps where event_id='{ev}' and profile_id='{profile_id(n)}'")[0]


def leave(c, seen, to='not_going'):
    rid, status, approval = seen
    for _ in range(3):
        if status == to:
            return False
        if c.rows(f"update event_rsvps set status='{to}', plus_ones=0 where id='{rid}' and status='{status}' "
                  f"and approval_status='{approval}' returning id"):
            return status == 'going' and approval != 'pending'
        status, approval = c.rows(f"select status,approval_status from event_rsvps where id='{rid}'")[0]
    raise AssertionError('the row never settled')


def promote(s, ev):
    cap = s.q(f"select capacity from events where id='{ev}'")
    if cap is not None and going(s, ev) >= int(cap):
        return None
    for _ in range(3):
        nxt = s.q(f"select id from event_rsvps where event_id='{ev}' and status='waitlist' and approval_status<>'pending' "
                  f"order by waitlisted_at, created_at limit 1")
        if not nxt:
            return None
        moved = s.rows(f"update event_rsvps set status='going' where id='{nxt}' and status='waitlist' returning id,status")
        if not moved:
            continue
        return moved[0][0] if moved[0][1] == 'going' else None
    return None


def cancel(c, s, ev, seen, notices):
    """One Cancel tap: leave, promote if this call freed the seat, one notice per promoted seat."""
    if leave(c, seen):
        moved = promote(s, ev)
        if moved:
            notices.append(moved)


def going(s, ev):
    return int(s.q(f"select count(*) from event_rsvps where event_id='{ev}' and status='going' and approval_status<>'pending'"))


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


def ok(label): print('PASS', label)


with pgfix.database() as db:
    c = build(db, [NEW])
    db.migration(c, NEW, __import__('events_fixture').ROOT)  # a second run changes nothing
    people(c, 6)
    s, s2 = server(db), server(db)
    m = {n: member(db, n) for n in range(1, 7)}
    m1_phone = member(db, 1)

    for i in range(ROUNDS):
        ev = event(c, f'final-{i}', 1)
        got = {}
        race(lambda: got.update(a=rsvp(m[1], ev, 1)), lambda: got.update(b=rsvp(m[2], ev, 2)))
        assert sorted(got.values()) == ['going', 'waitlist'], got
    ok(f'two members race the final spot, {ROUNDS} rounds: one seat, one waitlist')

    for i in range(ROUNDS):
        ev = event(c, f'mixed-{i}', 1)
        anon = db.client()
        anon.q('set role anon')
        race(lambda: rsvp(m[1], ev, 1),
             lambda: anon.q(f"select capture_guest_rsvp('{ev}','guest@example.test','Sample Guest')"))
        anon.close()
        assert going(s, ev) == 1 and s.q(f"select count(*) from event_rsvps where event_id='{ev}'") == '2'
    ok(f'a member and a signed-out guest race the final spot, {ROUNDS} rounds: one seat, one waitlist')

    # The acceptance path, with the winner cancelling from two devices at once.
    for i in range(ROUNDS):
        ev = event(c, f'cancel-{i}', 1)
        rsvp(m[1], ev, 1), rsvp(m[2], ev, 2), rsvp(m[3], ev, 3)
        seen, notices = row(s, ev, 1), []
        race(lambda: cancel(m[1], s, ev, seen, notices), lambda: cancel(m1_phone, s2, ev, seen, notices))
        cancel(m[1], s, ev, row(s, ev, 1), notices)  # and again, later
        assert [row(s, ev, n)[1] for n in (1, 2, 3)] == ['not_going', 'going', 'waitlist']
        assert notices == [row(s, ev, 2)[0]], notices
    ok(f'the winner cancels twice at once, then again, {ROUNDS} rounds: one promotion, one notice')

    # Capacity raised since people queued: the trigger no longer stops a second promotion.
    for i in range(ROUNDS):
        ev = event(c, f'raised-{i}', 1)
        [rsvp(m[n], ev, n) for n in (1, 2, 3, 4)]
        c.q(f"update events set capacity=3 where id='{ev}'")
        seen, notices = row(s, ev, 1), []
        race(lambda: cancel(m[1], s, ev, seen, notices), lambda: cancel(m1_phone, s2, ev, seen, notices))
        assert len(notices) == 1, notices
    ok(f'the same double cancel after capacity was raised, {ROUNDS} rounds: still one promotion')

    for i in range(ROUNDS):
        ev = event(c, f'two-{i}', 2)
        [rsvp(m[n], ev, n) for n in (1, 2, 3, 4, 5)]
        a, b, notices = row(s, ev, 1), row(s, ev, 2), []
        race(lambda: cancel(m[1], s, ev, a, notices), lambda: cancel(m[2], s2, ev, b, notices))
        assert len(notices) == len(set(notices)) == 2 and going(s, ev) == 2, notices
        assert row(s, ev, 5)[1] == 'waitlist'
    ok(f'two different people cancel at once, {ROUNDS} rounds: two people promoted, nobody twice')

    # Promoted while leaving: the caller last read 'waitlist', but holds a seat by the time it writes.
    ev = event(c, 'promoted-while-leaving', 1)
    [rsvp(m[n], ev, n) for n in (1, 2, 3)]
    stale, notices = row(s, ev, 2), []
    cancel(m[1], s, ev, row(s, ev, 1), notices)
    cancel(m[2], s, ev, stale, notices)
    assert [row(s, ev, n)[1] for n in (1, 2, 3)] == ['not_going', 'not_going', 'going'] and len(notices) == 2
    ok('a person promoted while leaving still leaves, and the next person gets the seat')

    ev = event(c, 'rejoin', 1)
    [rsvp(m[n], ev, n) for n in (1, 2, 3)]
    notices = []
    cancel(m[1], s, ev, row(s, ev, 1), notices)
    m[1].q(f"update event_rsvps set status='waitlist', waitlisted_at='2000-01-01' where id='{row(s, ev, 1)[0]}'")
    m[1].q(f"update event_rsvps set waitlisted_at='2000-01-01' where id='{row(s, ev, 1)[0]}'")
    cancel(m[2], s, ev, row(s, ev, 2), notices)
    assert row(s, ev, 3)[1] == 'going' and row(s, ev, 1)[1] == 'waitlist'
    ok('rejoining goes to the back of the waitlist, and a client cannot write its own place')

    # A pending request never held a seat, so withdrawing it promotes nobody.
    ev = event(c, 'pending', 3, rsvp_requires_approval='true')
    rsvp(m[1], ev, 1, approval='pending')
    assert leave(m[1], row(s, ev, 1)) is False
    rsvp(m[2], ev, 2, expect='42501')
    ok('withdrawing a request frees no seat, and a member cannot skip the host')

    # The same answer twice, and from two devices at once.
    ev = event(c, 'retry', 5)
    out = []

    def once(cl):
        try:
            out.append(rsvp(cl, ev, 1))
        except AssertionError as e:
            assert str(e).startswith('23505'), e
            out.append('23505')
    race(lambda: once(m[1]), lambda: once(m1_phone))
    assert sorted(out) == ['23505', 'going'] and going(s, ev) == 1
    for _ in range(3):
        c.q(f"set role anon; select capture_guest_rsvp('{ev}','Guest@Example.test','Sample Guest'); reset role")
    assert s.q(f"select count(*) from event_rsvps where event_id='{ev}' and guest_email='guest@example.test'") == '1'
    ok('a repeated RSVP, member or guest, is one row')

    # The upsert this replaced could never use the partial index.
    ins = f"insert into event_rsvps (event_id,profile_id,status) values ('{ev}','{profile_id(2)}','going')"
    m[2].q(ins + ' on conflict (event_id,profile_id) do update set status=excluded.status', expect='42P10')
    paid = event(c, 'paid', 5, join_mode="'tickets'", price_cents='2500')
    rsvp(m[2], paid, 2, expect='42501')
    ok('the old depth upsert is refused by the database; a free seat on a paid event is refused too')

    # Guest seats: the link is the ticket. Cancelled once it is dead; the promoted guest's works.
    for i in range(ROUNDS):
        ev = event(c, f'guest-{i}', 1)
        for g in ('first', 'second', 'third'):
            c.q(f"set role anon; select capture_guest_rsvp('{ev}','{g}@example.test','Sample Guest'); reset role")
            time.sleep(0.001)
        rid = {g: s.q(f"select id from event_rsvps where event_id='{ev}' and guest_email='{g}@example.test'") for g in ('first', 'second')}
        token = s.q(f"select mint_guest_seat_token('{rid['first']}')")
        a, b, yes = db.client(), db.client(), []
        a.q('set role anon'), b.q('set role anon')

        def release(cl, srv):
            if cl.q(f"select release_guest_seat('{token}')"):
                yes.append(promote(srv, ev))
        race(lambda: release(a, s), lambda: release(b, s2))
        assert yes == [rid['second']], yes
        assert a.q(f"select read_guest_seat('{token}')") is None, 'the cancelled link must be dead'
        fresh = s.q(f"select mint_guest_seat_token('{rid['second']}')")
        assert a.q(f"select read_guest_seat('{fresh}')->>'status'") == 'going'
        a.close(), b.close()
    ok(f'a guest cancels from two tabs, {ROUNDS} rounds: one promotion, old link dead, new link going')

    c.q(f"update events set is_cancelled=true where id='{ev}'")
    assert c.q(f"select read_guest_seat('{fresh}')") is None and c.q(f"select release_guest_seat('{fresh}')") is None
    before = s.q('select count(*) from event_rsvps')
    c.q(f"set role anon; select capture_guest_rsvp('{ev}','late@example.test','Late'); reset role")
    assert s.q('select count(*) from event_rsvps') == before
    flips = []
    live = event(c, 'cancel-once', 5)
    race(*[lambda x=x: flips.extend(x.rows(f"update events set is_cancelled=true where id='{live}' and not is_cancelled returning id")) for x in (s, s2)])
    assert len(flips) == 1
    ok('a cancelled event kills guest links and takes no seat; two cancels flip it once')

    # Payment is faked: a succeeded ticket row, then the refund function twice at once.
    c.q(f"insert into event_tickets (event_id,buyer_profile_id,status,stripe_payment_intent_id) values ('{paid}','{profile_id(3)}','succeeded','pi_fake_events')")
    s.q("select record_ticket_seat(id) from event_tickets where stripe_payment_intent_id='pi_fake_events'")
    assert row(s, paid, 3)[1:] == ('going', 'approved')
    refunds = []
    race(*[lambda x=x: refunds.extend(x.rows("select id from refund_ticket_atomic('pi_fake_events')")) for x in (s, s2)])
    assert len(refunds) == 1 and going(s, paid) == 0
    ok('a faked paid ticket seats its buyer; two refunds at once unwind it once and free the seat')

    # Reminders follow the date.
    ev = event(c, 'moves', 5)
    rsvp(m[1], ev, 1)
    c.q(f"insert into event_tickets (event_id,guest_email,status) values ('{ev}','buyer@example.test','succeeded')")
    stamp = 'reminder_7d_sent_at=now(), reminder_24h_sent_at=now(), reminder_2h_sent_at=now()'
    read = 'select num_nonnulls(reminder_7d_sent_at), num_nonnulls(reminder_24h_sent_at, reminder_2h_sent_at) from {} where event_id=\'' + ev + '\''
    for change, want in (("title='Renamed'", ('1', '2')), ("starts_at=starts_at+interval '30 minutes'", ('1', '0')),
                         ("starts_at=starts_at+interval '3 days'", ('0', '0')), ("time_zone='America/Denver'", ('1', '0'))):
        s.q(f"update event_rsvps set {stamp} where event_id='{ev}'; update event_tickets set {stamp} where event_id='{ev}'")
        s.q(f"update events set {change} where id='{ev}'")
        for t in ('event_rsvps', 'event_tickets'):
            assert s.rows(read.format(t)) == [want], (change, t, s.rows(read.format(t)))
    ok('moving the start re-arms reminders for RSVPs and tickets; a rename or a nudge does not resend the week note')

    # An RSVP write holds its row and wants the event; a move holds the event and wants the rows.
    for i in range(ROUNDS):
        ev = event(c, f'lock-{i}', 1)
        rsvp(m[1], ev, 1), rsvp(m[2], ev, 2)
        s.q(f"update event_rsvps set reminder_24h_sent_at=now() where event_id='{ev}'")
        c.q(f"update events set capacity=2 where id='{ev}'")
        race(lambda: s.q(f"update event_rsvps set status='going' where event_id='{ev}' and status='waitlist'"),
             lambda: s2.q(f"update events set starts_at=starts_at+interval '1 day' where id='{ev}'"))
    ok(f'a promotion and a date change at once, {ROUNDS} rounds: no deadlock')
