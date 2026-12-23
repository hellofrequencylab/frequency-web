#!/usr/bin/env python3
"""Deleting a contact who wrote in, and a question asked when the contact allowance is full, on real
PostgreSQL 17 (supabase/migrations/20270404150000_contact_deletion_keeps_the_messages.sql).
Run: PGFIX_DIR=<path-b>/bin python3 test/local-db/delete_contact_who_wrote.py

Proves: the messages stay and the person does not · an opt-out stays · another Space is never reached ·
it is all or nothing, once, even when two people press it together · a question with no contact is one
thread, and never makes a contact · a plain delete of someone who wrote in is still refused.

What is real: the conversation tables, the Relay migrations and this one. What is FAKED: every other table is a
small stand-in with only the columns and links used here. Not covered: the screens and the mail worker."""
import os, sys, threading
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
OWNER, STAFF, MEMBER = uid(1), uid(2), uid(3)
STUDIO, OTHER, CLOSED, NOBODY = uid(11), uid(12), uid(13), uid(14)
JANE, TWIN, SAM, PAT, OUT = uid(21), uid(22), uid(23), uid(24), uid(25)
passed = 0
def ok(name, cond, got=None):
    global passed
    if not cond: raise AssertionError(f'{name}: {got}')
    passed += 1; print('ok ', name)

STUBS = f"""
create table public.profiles (id uuid primary key, auth_user_id uuid unique);
create table public.spaces (id uuid primary key, owner_profile_id uuid references public.profiles(id), status text not null default 'active');
create table public.contacts (id uuid primary key default gen_random_uuid(), space_id uuid references public.spaces(id) on delete cascade,
  email text not null, display_name text, consent_state text not null default 'unknown', profile_id uuid, meta jsonb not null default '{{}}');
create unique index on public.contacts (space_id, lower(email));
create table public.support_tickets (id uuid primary key);
create table public.campaigns (id uuid primary key);
create function public.get_my_profile_id() returns uuid language sql stable security definer as
  $f$ select id from public.profiles where auth_user_id = auth.uid() $f$;
create table public.notification_queue (id uuid primary key default gen_random_uuid(), kind text not null, dedupe_key text,
  payload jsonb not null, status text not null default 'pending', max_attempts int, run_after timestamptz, updated_at timestamptz);
create unique index on public.notification_queue(dedupe_key) where dedupe_key is not null;
create table public.email_suppressions (id uuid primary key default gen_random_uuid(), email text not null, reason text not null, space_id uuid);
create unique index on public.email_suppressions (coalesce(space_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(email));
create table public.contact_interactions (id uuid primary key default gen_random_uuid(), space_id uuid, subject_kind text, subject_id uuid, idempotency_key text, body text);
create table public.item_comments (id uuid primary key default gen_random_uuid(), space_id uuid, subject_type text, subject_id uuid, body text);
create table public.thread_reads (subject_type text, subject_id uuid);
create table public.notifications (id uuid primary key default gen_random_uuid(), reference_type text, reference_id uuid, body text);
create table public.client_notes (id uuid primary key default gen_random_uuid(), contact_id uuid references public.contacts(id) on delete cascade, body text);
insert into public.profiles values ('{OWNER}', '{OWNER}'), ('{STAFF}', '{STAFF}'), ('{MEMBER}', '{MEMBER}');
insert into public.spaces values ('{STUDIO}', '{OWNER}', 'active'), ('{OTHER}', '{STAFF}', 'active'), ('{CLOSED}', '{OWNER}', 'archived'), ('{NOBODY}', null, 'active');
insert into public.contacts (id, space_id, email, display_name, consent_state, profile_id, meta) values
  ('{JANE}', '{STUDIO}', 'Jane.Doe+a@example.test', 'Jane Doe', 'unsubscribed', '{MEMBER}', '{{"phone":"(760) 555-0100"}}'),
  ('{TWIN}', '{OTHER}', 'jane.doe+a@example.test', 'Jane Doe', 'subscribed', '{MEMBER}', '{{}}'),
  ('{SAM}', '{STUDIO}', 'sam@example.test', 'Sam', 'unknown', null, '{{}}'),
  ('{PAT}', '{STUDIO}', 'pat@example.test', 'Pat (Q*) Lee', 'unknown', null, '{{}}'),
  ('{OUT}', '{STUDIO}', 'out@example.test', 'Out There', 'unknown', null, '{{}}');
"""
AFTER = """grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to service_role; alter role service_role bypassrls;"""
ADDR = 'jane.doe+a@example.test'
drop = lambda c, s=STUDIO: f"select public.delete_space_contact('{s}','{c}')"
def guest(key, q='Is there parking?', email='new@example.test', space=STUDIO, source='contact_form', name='New Person'):
    return f"select public.intake_relay_question_without_contact('{space}','{source}','{uid(key)}','{email}','{name}',$q${q}$q$)"
def known(key, contact, email, q='Is there parking?', source='contact_form'):
    return f"select public.intake_relay_inquiry('{STUDIO}','{contact}','{source}','{uid(key)}','{email}',$q${q}$q$)"

with pgfix.database() as db:
    svc, a, b, public = db.client(), db.client(), db.client(), db.client()
    svc.q(STUBS)
    for m in ('conversations_spine', 'relay_inquiry', 'relay_pending_inquiries'): db.migration(svc, m, ROOT)
    intents = (ROOT / 'supabase/migrations/20270346007600_email_atomic_bridge_intents.sql').read_text()
    svc.q(intents[intents.index('create table public.email_delivery_intents'):intents.index('alter table public.email_delivery_intents')])
    for _ in range(2): db.migration(svc, 'contact_deletion_keeps_the_messages', ROOT)
    svc.q(AFTER)
    ok('the migration loads, and loads a second time', True)
    for c in (svc, a, b): c.q('set role service_role')
    for role in ('anon', 'authenticated'):
        public.q(f'reset role; set role {role}')
        public.q(drop(JANE), expect='42501'); public.q(guest(1), expect='42501')
    ok('a visitor or a member cannot call either function', True)
    n = lambda t, w='true': int(svc.q(f'select count(*) from public.{t} where {w}'))
    def both(sql):
        out = [None] * 2; gate = threading.Barrier(2)
        def run(i, c): gate.wait(); out[i] = c.q(sql[i])
        ts = [threading.Thread(target=run, args=(i, c)) for i, c in enumerate((a, b))]
        [t.start() for t in ts]; [t.join() for t in ts]
        return out

    # A question with no room for a contact.
    people = n('contacts')
    out = both([guest(1), guest(1)])
    ok('a question sent twice at the same moment is one thread with one message', bool(out[0]) and out[0] == out[1]
       and n('comms_conversations') == 1 and n('comms_messages') == 1 and n('comms_assignments') == 1, out)
    ok('it names the visitor, goes to the owner and makes no contact', n('contacts') == people and svc.rows(
       "select external_email, metadata->>'visitor_name', assigned_to::text, contact_id::text, status from public.comms_conversations")
       == [('new@example.test', 'New Person', OWNER, None, 'open')])
    ok('other words or another sender under the same key are refused', svc.q(guest(1, 'Else?')) is None
       and svc.q(guest(1, email='x@example.test')) is None and n('comms_conversations') == 1)
    for name, sql in [('a closed Space', guest(2, space=CLOSED)), ('a Space with no owner', guest(2, space=NOBODY)),
                      ('an unknown source', guest(2, source='event')), ('an empty question', guest(2, '  '))]:
        ok(f'{name} adds nothing', svc.q(sql) is None and n('comms_conversations') == 1)
    t = svc.q(guest(3, email='SAM@example.test'))
    ok('someone the Space already has keeps their own record', svc.q(f"select contact_id from public.comms_conversations where id='{t}'") == SAM)
    ok('and a retry through the other door is the same thread', svc.q(known(3, SAM, 'sam@example.test')) == t)
    t = svc.q(guest(4, email='late@example.test'))
    late = svc.q(f"insert into public.contacts(space_id, email) values ('{STUDIO}','late@example.test') returning id")
    ok('a retry after room was made does not show the question twice', svc.q(known(4, late, 'late@example.test')) == t)

    # Jane writes in, on her own thread, on Sam's thread, and in another Space.
    svc.q('reset role')
    thread = svc.q(f"""insert into public.comms_conversations(subject, subject_id, contact_id, external_email, space_id, owner_profile_id, provider_thread_id, context, ai, metadata)
      values ('Jane Doe asks', '{JANE}', '{JANE}', '{ADDR}', '{STUDIO}', '{OWNER}', '<root@janedoe.test>', '{{"ip":"1.2.3.4"}}', '{{"summary":"Jane"}}', '{{"relay_source":"concierge","relay_inquiry":"k","visitor_name":"Jane Doe"}}') returning id""")
    msg = lambda conv, cols, vals: svc.q(f"insert into public.comms_messages(conversation_id, {cols}) values ('{conv}', {vals}) returning id")
    first = msg(thread, 'author_contact_id, body, body_html, external_message_id, metadata', f"""'{JANE}', 'I am jane doe, {ADDR.upper()} or (760) 555-0100. Is Jane late?', '<p>JANE DOE</p>', '<m1@janedoe.test>', '{{"from":"{ADDR}","resend_email_id":"r1","attachments":[{{"path":"p"}}]}}'""")
    sent = msg(thread, 'author_id, author_kind, direction, body, external_message_id', f"'{STAFF}', 'staff', 'outbound', 'Hi Jane Doe', '<conv.1.x@send>'")
    held = msg(thread, 'author_id, author_kind, direction, body, delivery_status, metadata', f"""'{STAFF}', 'staff', 'outbound', 'On its way', 'queued', '{{"batch_to":"{ADDR}"}}'""")
    member = svc.q(f"insert into public.comms_conversations(subject, member_profile_id, external_email, space_id, kind) values ('Hello', '{MEMBER}', '{ADDR}', '{STUDIO}', 'leader') returning id")
    msg(member, 'author_id, author_kind, body', f"'{MEMBER}', 'member', 'As a member'")
    sams = svc.q(f"select id from public.comms_conversations where contact_id='{SAM}'")
    cc = msg(sams, 'author_contact_id, body', f"'{JANE}', 'Copied in'")
    twins = svc.q(f"insert into public.comms_conversations(subject, subject_id, contact_id, external_email, space_id, member_profile_id) values ('Jane Doe', '{TWIN}', '{TWIN}', '{ADDR}', '{OTHER}', '{MEMBER}') returning id")
    msg(twins, 'author_contact_id, body', f"'{TWIN}', 'Jane Doe here'")
    job = svc.q(f"""insert into public.notification_queue(kind, payload) values ('email', '{{"to":"{ADDR}"}}') returning id""")
    svc.q(f"insert into public.email_delivery_intents(conversation_id, message_id, logical_send_key, payload, queue_job_id) values ('{thread}','{sent}','k','{{}}','{job}')")
    for space, who in ((STUDIO, JANE), (OTHER, TWIN)):
        svc.q(f"""insert into public.contact_interactions(space_id, subject_kind, subject_id, idempotency_key) values ('{space}','contact','{who}',null), ('{space}','profile','{MEMBER}','conv-msg:{who}'), ('{space}','profile','{MEMBER}','class:{who}');
          insert into public.item_comments(space_id, subject_type, subject_id) values ('{space}','contact','{who}');
          insert into public.notifications(reference_type, reference_id) values ('contact','{who}');
          insert into public.client_notes(contact_id) values ('{who}')""")
    svc.q(f"delete from public.contacts where id='{JANE}'", expect='23514')
    ok('a plain delete of someone who wrote in is still refused', n('contacts', f"id='{JANE}'") == 1)
    svc.q('set role service_role')
    ok('another Space cannot delete her', svc.q(drop(JANE, OTHER)) == 'not_found' and n('contacts', f"id='{JANE}'") == 1)
    svc.q(f"insert into public.relay_pending_inquiries(space_id, contact_id, inquiry_id, email, question) values ('{STUDIO}','{JANE}','{uid(9)}','{ADDR}','Wait')")
    ok('a question still on its way in holds the delete back', svc.q(drop(JANE)) == 'busy')
    svc.q('delete from public.relay_pending_inquiries')
    svc.q(f"""insert into public.notification_queue(kind, payload) values ('relay_concierge_assignment', '{{"spaceId":"{STUDIO}","email":"{ADDR}","guest":true}}')""")
    ok('and so does one waiting to be tried again', svc.q(drop(JANE)) == 'busy' and n('contacts', f"id='{JANE}'") == 1)
    svc.q("update public.notification_queue set status='failed' where kind='relay_concierge_assignment'")
    # A fault at the very end takes everything back.
    svc.q('reset role')
    svc.q("""create function public.boom() returns trigger language plpgsql as $f$ begin raise exception 'boom' using errcode='P0001'; end $f$;
      create trigger boom before delete on public.contacts for each row execute function public.boom()""")
    svc.q('set role service_role'); svc.q(drop(JANE), expect='P0001')
    ok('a fault part way changes nothing at all', n('email_suppressions') == 0 and svc.q(f"select author_contact_id from public.comms_messages where id='{first}'") == JANE
       and svc.q(f"select external_email from public.comms_conversations where id='{thread}'") == ADDR)
    svc.q('reset role'); svc.q('drop trigger boom on public.contacts'); svc.q('set role service_role')

    before = n('comms_messages'); out = both([drop(JANE), drop(JANE)])
    ok('two people deleting her at once delete her once', sorted(out) == ['deleted', 'not_found'], out)
    ok('every message is still there', n('comms_messages') == before)
    row = svc.rows(f"""select subject, contact_id::text, subject_id::text, member_profile_id::text, external_email, provider_thread_id, context::text, ai::text, metadata::text, status
      from public.comms_conversations where id='{thread}'""")[0]
    ok('the thread no longer says who she is', row == ('[removed] asks', None, None, None, None, None, '{}', '{}', '{"relay_source": "concierge", "contact_deleted": true}', 'closed'), row)
    body, html, meta, ext = svc.rows(f"select body, body_html, metadata::text, external_message_id from public.comms_messages where id='{first}'")[0]
    ok('nor do her words: name, address and phone are out, the rest is kept', body == 'I am [removed], [removed] or [removed]. Is Jane late?' and html == '<p>[removed]</p>', body)
    ok('nor the hidden details, and her files stay', 'example.test' not in meta and 'resend' not in meta and '"attachments": [{"path": "p"}]' in meta and 'janedoe' not in ext, (meta, ext))
    ok('the team member who answered is still named', svc.rows(f"select author_id::text, author_kind, body from public.comms_messages where id='{sent}'") == [(STAFF, 'staff', 'Hi [removed]')])
    ok('a reply still waiting to go out does not go', svc.q(f"select delivery_status from public.comms_messages where id='{held}'") == 'failed'
       and svc.rows(f"select status, payload::text from public.notification_queue where id='{job}'") == [('failed', '{}')] and n('email_delivery_intents') == 0)
    ok('her thread as a member of this Space has no name either', svc.rows(f"select member_profile_id::text, external_email from public.comms_conversations where id='{member}'") == [(None, None)]
       and n('comms_messages', f"conversation_id='{member}' and author_id is null and author_kind='contact'") == 1)
    ok('Sam’s thread is still Sam’s, and only her line on it lost its sender', svc.rows(f"select contact_id::text, status from public.comms_conversations where id='{sams}'") == [(SAM, 'open')]
       and svc.rows(f"select author_contact_id::text, body from public.comms_messages where id='{cc}'") == [(None, 'Copied in')]
       and n('comms_messages', f"conversation_id='{sams}' and author_contact_id='{SAM}'") == 1)
    ok('the other Space keeps everything it had', svc.rows(f"select contact_id::text, member_profile_id::text, external_email, subject from public.comms_conversations where id='{twins}'") == [(TWIN, MEMBER, ADDR, 'Jane Doe')]
       and n('contacts', f"id='{TWIN}'") == 1 and n('contact_interactions', f"space_id='{OTHER}'") == 3 and n('item_comments') == 1 and n('notifications') == 1 and n('client_notes') == 1)
    ok('her history here is gone, except what she did as a member', svc.rows(f"select subject_kind, idempotency_key from public.contact_interactions where space_id='{STUDIO}'") == [('profile', f'class:{JANE}')])
    ok('her no to email stays, for this Space', svc.rows('select email, reason, space_id::text from public.email_suppressions') == [(ADDR, 'unsubscribe', STUDIO)])
    ok('a stored question of hers is gone too', n('notification_queue', "kind='relay_concierge_assignment'") == 0)

    again = svc.q(f"insert into public.contacts(space_id, email) values ('{STUDIO}','{ADDR}') returning id")
    fresh = svc.q(known(30, again, ADDR, 'Me again'))
    ok('when she writes again it is a new thread, and the old one stays nameless', fresh not in (None, thread)
       and svc.q(f"select contact_id from public.comms_conversations where id='{thread}'") is None)
    ok('deleting her again keeps the one opt-out', svc.q(f"update public.contacts set consent_state='unsubscribed' where id='{again}' returning 1") == '1' and svc.q(drop(again)) == 'deleted' and n('email_suppressions') == 1)
    t = svc.q(known(31, PAT, 'pat@example.test', 'pat (q*) lee, .* and Patlee'))
    ok('a name full of symbols is read as plain text', svc.q(drop(PAT)) == 'deleted' and svc.q(f"select body from public.comms_messages where conversation_id='{t}'") == '[removed], .* and Patlee')
    ok('someone who only ever asked without a record is untouched by all this', n('comms_conversations', "external_email='new@example.test'") == 1)
    svc.q('reset role')
    far = svc.q(f"insert into public.comms_conversations(subject, contact_id, space_id) values ('Elsewhere', '{OUT}', '{OTHER}') returning id")
    msg(far, 'author_contact_id, body', f"'{OUT}', 'Hello'"); svc.q('set role service_role')
    ok('someone with a message outside the Space is refused, and nothing changes', svc.q(drop(OUT)) == 'in_use' and n('contacts', f"id='{OUT}'") == 1)
print(f'{passed} checks passed')
