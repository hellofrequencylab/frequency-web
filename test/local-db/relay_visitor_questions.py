#!/usr/bin/env python3
"""Concierge questions in Relay on real PostgreSQL 17 (supabase/migrations/20270401090700_relay_inquiry.sql
and 20270401091300_relay_pending_inquiries.sql).
Run: PGFIX_DIR=<path-b>/bin python3 test/local-db/relay_visitor_questions.py

Proves: a visitor's question becomes one thread assigned to the Space owner, however many times or at
once it is sent · a stranger's address, another Space or a closed Space adds nothing · only a person's
reply that went out closes it, and a bounce opens it again · a question caught by a crash is queued once.

What is real: the conversation tables, both migrations and their trigger. What is FAKED: profiles, spaces,
contacts, campaigns and tickets are small stand-ins, and the queue table has only the columns used here.
Not covered: email delivery, and the queue worker that calls intake again (vitest covers that worker)."""
import os, sys, threading
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
OWNER, STAFF, STUDIO, OTHER, CLOSED = uid(1), uid(2), uid(11), uid(12), uid(13)
GUEST, ELSEWHERE, LATE = uid(21), uid(22), uid(23)
passed = 0
def ok(name, cond, got=None):
    global passed
    if not cond: raise AssertionError(f'{name}: {got}')
    passed += 1; print('ok ', name)

STUBS = f"""
create table public.profiles (id uuid primary key, auth_user_id uuid unique);
create table public.spaces (id uuid primary key, owner_profile_id uuid references public.profiles(id), status text not null default 'active');
create table public.contacts (id uuid primary key, space_id uuid references public.spaces(id) on delete cascade, email text);
create table public.support_tickets (id uuid primary key);
create table public.campaigns (id uuid primary key);
create function public.get_my_profile_id() returns uuid language sql stable security definer as
  $f$ select id from public.profiles where auth_user_id = auth.uid() $f$;
create table public.notification_queue (id uuid primary key default gen_random_uuid(), kind text not null, dedupe_key text,
  payload jsonb not null, max_attempts int, run_after timestamptz);
create unique index on public.notification_queue(dedupe_key) where dedupe_key is not null;
insert into public.profiles values ('{OWNER}', '{OWNER}'), ('{STAFF}', '{STAFF}');
insert into public.spaces values ('{STUDIO}', '{OWNER}', 'active'), ('{OTHER}', '{STAFF}', 'active'), ('{CLOSED}', '{OWNER}', 'archived');
insert into public.contacts values ('{GUEST}', '{STUDIO}', 'Guest@Example.test'), ('{ELSEWHERE}', '{OTHER}', 'guest@example.test'), ('{LATE}', '{CLOSED}', 'guest@example.test');
"""
AFTER = """grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on public.comms_conversations, public.comms_messages, public.comms_assignments,
  public.spaces, public.contacts, public.profiles, public.notification_queue to service_role;
grant select, update on public.spaces, public.contacts to service_role;
alter role service_role bypassrls;"""

def ask(key, question='Can I arrive late?', space=STUDIO, contact=GUEST, email='guest@example.test', source='concierge'):
    return f"select public.intake_relay_inquiry('{space}','{contact}','{source}','{uid(key)}','{email}',$q${question}$q$)"
def reply(thread, kind='staff', author=STAFF, status='sent', internal=False, at='now()'):
    return f"""insert into public.comms_messages(conversation_id, author_id, author_kind, direction, body, is_internal, delivery_status, occurred_at)
      values ('{thread}', {f"'{author}'" if author else 'null'}, '{kind}', '{'internal' if internal else 'outbound'}', 'Yes, come in.', {str(internal).lower()}, '{status}', {at}) returning id"""

with pgfix.database() as db:
    svc, a, b, public = db.client(), db.client(), db.client(), db.client()
    svc.q(STUBS)
    db.migration(svc, 'conversations_spine', ROOT)
    for _ in range(2):
        db.migration(svc, 'relay_inquiry', ROOT)
        db.migration(svc, 'relay_pending_inquiries', ROOT)
    svc.q(AFTER)
    ok('both migrations load, and load a second time', True)
    for c in (svc, a, b): c.q('set role service_role')
    threads = lambda: svc.q('select count(*) from public.comms_conversations')
    status = lambda t: svc.q(f"select status from public.comms_conversations where id='{t}'")

    for role in ('anon', 'authenticated'):
        public.q(f'reset role; set role {role}')
        public.q(ask(1), expect='42501')
        public.q('select public.recover_relay_inquiries()', expect='42501')
        public.q('select * from public.relay_pending_inquiries', expect='42501')
    ok('a visitor or member cannot call the intake, run recovery or read waiting questions', True)

    out = [None] * 2; gate = threading.Barrier(2)
    def run(i, c):
        gate.wait(); out[i] = c.q(ask(1))
    ts = [threading.Thread(target=run, args=(i, c)) for i, c in enumerate((a, b))]
    [t.start() for t in ts]; [t.join() for t in ts]
    first = out[0]
    ok('one question sent twice at the same moment is one thread', bool(first) and out[0] == out[1] and threads() == '1', out)
    ok('it is open and assigned to the Space owner, with one line in the assignment history',
       svc.rows(f"select status, assigned_to::text, metadata->>'relay_source' from public.comms_conversations") == [('open', OWNER, 'concierge')]
       and svc.rows('select assigned_to::text, reason from public.comms_assignments') == [(OWNER, 'inquiry')])
    ok('and holds the question once', svc.rows('select body, direction from public.comms_messages') == [('Can I arrive late?', 'inbound')])
    ok('changed words under the same key are refused, not swallowed', svc.q(ask(1, 'Something else?')) is None and threads() == '1')
    ok('a second question from the same person is its own thread', svc.q(ask(2, 'Is there parking?')) not in (None, first) and threads() == '2')

    for name, sql in [('another address', ask(3, email='other@example.test')), ('a contact of another Space', ask(3, contact=ELSEWHERE)),
                      ('a closed Space', ask(3, space=CLOSED, contact=LATE)), ('an unknown source', ask(3, source='bot')), ('an empty question', ask(3, '  '))]:
        ok(f'{name} adds nothing', svc.q(sql) is None and threads() == '2')

    svc.q(reply(first, internal=True)); svc.q(reply(first, 'vera', None)); held = svc.q(reply(first, status='queued'))
    ok('a private note, an AI message or a reply still waiting to send does not close the question', status(first) == 'open')
    svc.q(f"update public.comms_messages set delivery_status='sent' where id='{held}'")
    ok('a person’s reply closes it once it goes out', status(first) == 'resolved')
    svc.q(f"update public.comms_messages set delivery_status='bounced' where id='{held}'")
    ok('a bounce opens it again', status(first) == 'open')
    good = svc.q(reply(first)); svc.q(f"update public.comms_messages set delivery_status='failed' where id='{held}'")
    ok('an old failure cannot reopen a question a newer reply answered', bool(good) and status(first) == 'resolved')
    svc.q(f"update public.comms_conversations set status='open', last_inbound_at=now() + interval '1 minute' where id='{first}'")
    svc.q(reply(first))
    ok('a reply written before the visitor’s newest message does not close it', status(first) == 'open')
    plain = svc.q(f"insert into public.comms_conversations(subject, subject_id, contact_id, space_id) values ('Hello', '{GUEST}', '{GUEST}', '{STUDIO}') returning id")
    svc.q(reply(plain))
    ok('ordinary conversations keep their own status', status(plain) == 'open')

    svc.q(f"""insert into public.relay_pending_inquiries(space_id, contact_id, inquiry_id, email, question, retry_at)
      values ('{STUDIO}','{GUEST}','{uid(9)}','guest@example.test','Lost?', now() - interval '1 minute'),
             ('{STUDIO}','{GUEST}','{uid(10)}','guest@example.test','Too new', now() + interval '1 minute')""")
    ok('a question caught by a crash is queued once, and a fresh one is left alone',
       svc.q('select public.recover_relay_inquiries()') == '1' and svc.q('select public.recover_relay_inquiries()') == '0'
       and svc.rows("select payload->>'question' from public.notification_queue") == [('Lost?',)]
       and svc.q('select count(*) from public.relay_pending_inquiries') == '1')
    svc.q(f"insert into public.relay_pending_inquiries(space_id, contact_id, inquiry_id, email, question) values ('{OTHER}','{ELSEWHERE}','{uid(11)}','guest@example.test','Mine')")
    svc.q('reset role')
    svc.q(f"delete from public.contacts where id in ('{GUEST}','{ELSEWHERE}')", expect='23514')
    ok('a contact who has written in cannot be removed, and takes the whole statement down with them',
       svc.q(f"select count(*) from public.contacts where id in ('{GUEST}','{ELSEWHERE}')") == '2')
    svc.q(f"delete from public.contacts where id='{ELSEWHERE}'")
    ok('removing a contact removes their waiting question with it', svc.q(f"select count(*) from public.relay_pending_inquiries where contact_id='{ELSEWHERE}'") == '0')
print(f'{passed} checks passed')
