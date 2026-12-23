"""A guest's second submit, a guest who comes back, and the plain RSVP feed line, on real PostgreSQL.

  PGFIX_DIR=<folder with pgfix.py> python3 test/local-db/events_guest_rejoin.py
  EVENTS_WITHOUT_FIX=1 ...   runs the same checks without 20270402020100 and shows each defect.

The statements are the ones the app sends:
  capture_guest_rsvp   app/(main)/events/guest-rsvp-actions.ts, as anon
  claim_guest_receipt  lib/events/guest-rsvp-email.ts, on the server role, before the seat link is minted
  release_guest_seat   the seat page's "give my place back", as anon
  event_posts insert   app/(main)/events/actions.ts syncRsvpActivityPost, a plain Going with no note
Synthetic addresses only. Nothing is mailed.
"""
import os
import threading

from events_fixture import ROOT, build, event, people, pgfix, profile_id, server

FIX = 'guest_rejoin_receipt_and_rsvp_feed'
WITH_FIX = not os.environ.get('EVENTS_WITHOUT_FIX')
ROUNDS = 25

# The feed table as 20260613100000 creates it, then the repo's own kind migration on top.
FEED = """
create table public.event_posts (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  body text not null default '', image_url text, created_at timestamptz not null default now(),
  constraint event_posts_not_empty check (length(trim(body)) > 0 or image_url is not null));
"""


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


failures = []


def check(label, fn):
    try:
        fn()
        print('PASS', label)
    except AssertionError as e:
        failures.append(label)
        print('FAIL', label, '-', e)


with pgfix.database() as db:
    c = build(db, ['event_waitlist_order_and_reminder_reset'])
    c.q(FEED)
    db.migration(c, 'event_posts_kind', ROOT)
    if WITH_FIX:
        db.migration(c, FIX, ROOT)
        db.migration(c, FIX, ROOT)  # a second run changes nothing
    c.q('grant all on all tables in schema public to authenticated, service_role')
    people(c, 3)
    s, s2 = server(db), server(db)

    def capture(cl, ev, email):
        cl.q(f"set role anon; select capture_guest_rsvp('{ev}','{email}','Sample Guest'); reset role")

    def seat(ev, email):
        return s.rows(f"select id,status,approval_status from event_rsvps where event_id='{ev}' and guest_email='{email}'")

    def receipt(srv, rid, sent):
        # What sendGuestRsvpReceipt does: claim, and only a won claim mints and mails.
        if srv.q(f"select claim_guest_receipt('{rid}')") == 't':
            sent.append(srv.q(f"select mint_guest_seat_token('{rid}')"))

    def double_tap():
        for i in range(ROUNDS):
            ev = event(c, f'double-{i}', 5)
            a, b, sent = db.client(), db.client(), []
            race(lambda: capture(a, ev, 'guest.double@example.test'), lambda: capture(b, ev, 'guest.double@example.test'))
            rid = seat(ev, 'guest.double@example.test')[0][0]
            race(lambda: receipt(s, rid, sent), lambda: receipt(s2, rid, sent))
            a.close(), b.close()
            assert len(seat(ev, 'guest.double@example.test')) == 1
            assert len(sent) == 1, f'{len(sent)} receipts'
            assert c.q(f"set role anon; select read_guest_seat('{sent[0]}')->>'status'") == 'going', 'the one link sent must work'
            c.q('reset role')
    check(f'a double-tapped guest form, {ROUNDS} rounds: one seat, one receipt, and its link works', double_tap)

    def come_back():
        ev = event(c, 'again', 5)
        email = 'guest.again@example.test'
        capture(c, ev, email)
        rid = seat(ev, email)[0][0]
        token = s.q(f"select mint_guest_seat_token('{rid}')")
        c.q(f"set role anon; select release_guest_seat('{token}'); reset role")
        assert seat(ev, email)[0][1] == 'not_going'
        capture(c, ev, email)
        assert seat(ev, email)[0][1:] == ('going', 'none'), seat(ev, email)
        sent = []
        receipt(s, rid, sent)
        assert len(sent) == 1, 'a guest who comes back gets a receipt with a live link'
    check('a guest who gave their place back reserves again with the same address and is mailed', come_back)

    def come_back_full():
        ev = event(c, 'again-full', 1)
        email = 'guest.back@example.test'
        capture(c, ev, email)
        rid = seat(ev, email)[0][0]
        token = s.q(f"select mint_guest_seat_token('{rid}')")
        c.q(f"set role anon; select release_guest_seat('{token}'); reset role")
        capture(c, ev, 'guest.next@example.test')
        capture(c, ev, 'guest.later@example.test')
        capture(c, ev, email)
        assert seat(ev, email)[0][1] == 'waitlist', seat(ev, email)
        first = s.q(f"select guest_email from event_rsvps where event_id='{ev}' and status='waitlist' order by waitlisted_at, created_at limit 1")
        assert first == 'guest.later@example.test', f'{first} is first in the queue'
    check('a guest who comes back to a full room waits at the back of the queue', come_back_full)

    def held_rows_stay():
        ev = event(c, 'held', 1)
        capture(c, ev, 'guest.one@example.test')
        capture(c, ev, 'guest.two@example.test')
        before = seat(ev, 'guest.two@example.test')[0][1:]
        capture(c, ev, 'guest.two@example.test')
        assert seat(ev, 'guest.two@example.test')[0][1:] == before == ('waitlist', 'none'), 'a resubmit must not leave the waitlist'
        s.q(f"update event_rsvps set approval_status='pending' where event_id='{ev}' and guest_email='guest.one@example.test'")
        capture(c, ev, 'guest.one@example.test')
        assert seat(ev, 'guest.one@example.test')[0][1:] == ('going', 'pending'), 'a resubmit must not clear a pending request'
    check('a resubmit still never moves a waitlisted or pending seat', held_rows_stay)

    def plain_going():
        ev = event(c, 'feed', 5)
        c.q(f"insert into event_posts (event_id,profile_id,body,kind) values ('{ev}','{profile_id(1)}','','rsvp')")
        c.q(f"update event_posts set body='' where event_id='{ev}' and kind='rsvp'")
        c.q(f"insert into event_posts (event_id,profile_id,body,kind) values ('{ev}','{profile_id(2)}','  ','comment')",
            expect='23514')
    check('a plain Going with no note writes its feed line; an empty comment is still refused', plain_going)

if failures:
    raise SystemExit(f'{len(failures)} failed: {failures}')
