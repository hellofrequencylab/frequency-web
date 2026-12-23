#!/usr/bin/env python3
"""Programs on real PostgreSQL 17: a Program's Chapter list and its enrollment switch.
Run: PGFIX_DIR=<path-b>/bin python3 test/local-db/programs_chapters.py

Proves supabase/migrations/20270402110200_program_chapters_and_enrollment.sql: only the service
role can read or write either table, a signed-in member and a signed-out visitor are refused,
two managers saving at the same moment leave one whole answer, closing enrollment while a
Chapter is being added never lists it by accident, and removing a Circle, a Program or a
manager's profile cleans up.

What is real: the two tables, their keys, checks, foreign keys, row level security and grants,
loaded twice from the proposal itself, and independent database sessions racing for real.

What is MIRRORED: the statements below repeat, one per transaction as the app's service-role
client sends them through PostgREST, the writes in lib/programs/chapter-listings.ts
(writeChapterOrder, writeChapterListing, pinListedChapters, writeProgramEnrollment). The
TypeScript itself, the screens and who may press what are covered by
app/(main)/spaces/[slug]/settings/program/program-chapters.test.tsx (mocked database).

What is FAKED: profiles, topical_channels and circles are three-column stubs."""
import os, sys, threading
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
PROGRAM, OTHER, ADMIN_A, ADMIN_B = uid(1), uid(2), uid(11), uid(12)
CH = [uid(100 + i) for i in range(6)]
ROUNDS = 15
passed = 0
def ok(name, cond, got=None):
    global passed
    if not cond: raise AssertionError(f'{name}: {got}')
    passed += 1; print('ok ', name)

STUBS = """
create table public.profiles (id uuid primary key, display_name text);
create table public.topical_channels (id uuid primary key, name text);
create table public.circles (id uuid primary key, name text);
grant usage on schema public to anon, authenticated, service_role;
grant select on public.profiles, public.topical_channels, public.circles to service_role;
alter role service_role bypassrls;
"""
SNAP = """select md5(string_agg(x, '|' order by x)) from (
  select 'col:'||table_name||':'||column_name||':'||data_type||':'||coalesce(column_default,'') x from information_schema.columns where table_name like 'program_%'
  union all select 'con:'||conname||':'||pg_get_constraintdef(oid) from pg_constraint where conrelid::regclass::text like 'program_%'
  union all select 'idx:'||indexdef from pg_indexes where tablename like 'program_%'
  union all select 'grant:'||table_name||':'||grantee||':'||privilege_type from information_schema.role_table_grants where table_name like 'program_%'
  union all select 'rls:'||relname||':'||relrowsecurity from pg_class where relname like 'program_%' and relkind='r'
  union all select 'pol:'||tablename||':'||policyname from pg_policies where tablename like 'program_%') s"""

def together(jobs):
    out = [None] * len(jobs); gate = threading.Barrier(len(jobs))
    def run(i):
        gate.wait()
        try: out[i] = jobs[i]()
        except Exception as e: out[i] = e
    ts = [threading.Thread(target=run, args=(i,)) for i in range(len(jobs))]
    [t.start() for t in ts]; [t.join() for t in ts]
    for o in out:
        if isinstance(o, Exception): raise o
    return out

# ── mirrors of lib/programs/chapter-listings.ts ──
def write_order(c, ids, who, sort=True):
    """writeChapterOrder for rows that exist: position only, published and note untouched.
    The app sends the rows sorted by id; sort=False is what it did before that fix."""
    rows = sorted(enumerate(ids), key=lambda r: r[1]) if sort else list(enumerate(ids))
    vals = ','.join(f"('{PROGRAM}','{cid}',{i},'{who}')" for i, cid in rows)
    c.q(f"""insert into public.program_chapter_listings(channel_id, circle_id, position, updated_by) values {vals}
            on conflict (channel_id, circle_id) do update set position = excluded.position, updated_by = excluded.updated_by, updated_at = now()""")
def pin(c, ids, who):
    """pinListedChapters: a listed row for each, rows that exist left alone."""
    vals = ','.join(f"('{PROGRAM}','{cid}',{50 + i},true,'{who}')" for i, cid in enumerate(ids))
    c.q(f"insert into public.program_chapter_listings(channel_id, circle_id, position, published, updated_by) values {vals} on conflict (channel_id, circle_id) do nothing")
def set_listed(c, cid, listed, who):
    """writeChapterListing: update, and insert only when there was no row."""
    hit = c.q(f"update public.program_chapter_listings set published={listed}, updated_by='{who}', updated_at=now() where channel_id='{PROGRAM}' and circle_id='{cid}' returning circle_id")
    if hit is None:
        c.q(f"""insert into public.program_chapter_listings(channel_id, circle_id, position, published, updated_by) values ('{PROGRAM}','{cid}',99,{listed},'{who}')
                on conflict (channel_id, circle_id) do update set published = excluded.published, updated_by = excluded.updated_by, updated_at = now()""")
def enrollment(c, is_open, note, who):
    n = 'null' if note is None else "'" + note + "'"
    c.q(f"""insert into public.program_enrollment(channel_id, is_open, note, updated_by) values ('{PROGRAM}',{is_open},{n},'{who}')
            on conflict (channel_id) do update set is_open = excluded.is_open, note = excluded.note, updated_by = excluded.updated_by, updated_at = now()""")
def listed_ids(c):
    """What a member is shown (chapterListingState): the row decides; no row follows enrollment."""
    return [r[0] for r in c.rows(f"""select k.id from public.circles k
      left join public.program_chapter_listings l on l.circle_id = k.id and l.channel_id = '{PROGRAM}'
      left join public.program_enrollment e on e.channel_id = '{PROGRAM}'
      where k.id = any(array[{','.join("'" + x + "'" for x in CH)}]::uuid[]) and coalesce(l.published, coalesce(e.is_open, true))
      order by l.position nulls last, k.id""")]

with pgfix.database() as db:
    svc, a, b, m = db.client(), db.client(), db.client(), db.client()
    svc.q(STUBS)
    db.migration(svc, 'program_chapters_and_enrollment', ROOT)
    first = svc.q(SNAP)
    db.migration(svc, 'program_chapters_and_enrollment', ROOT)
    ok('the proposal loads twice and leaves every column, key, index, grant and policy the same', svc.q(SNAP) == first)
    ok('row level security is on for both tables, with no policy at all',
       svc.rows("select relrowsecurity from pg_class where relname in ('program_chapter_listings','program_enrollment')") == [('t',), ('t',)]
       and svc.q("select count(*) from pg_policies where tablename like 'program_%'") == '0')
    ok('anon and authenticated hold no privilege on either table',
       svc.q("select count(*) from information_schema.role_table_grants where table_name in ('program_chapter_listings','program_enrollment') and grantee in ('anon','authenticated','PUBLIC')") == '0')

    svc.q(f"insert into public.profiles values ('{ADMIN_A}','Sample Admin'),('{ADMIN_B}','Second Admin')")
    svc.q(f"insert into public.topical_channels values ('{PROGRAM}','North Method'),('{OTHER}','South Method')")
    svc.q('insert into public.circles values ' + ','.join(f"('{c}','Chapter {i}')" for i, c in enumerate(CH)))
    for c in (svc, a, b): c.q('set role service_role')

    # ── who may touch the tables ──
    write_order(svc, CH[:3], ADMIN_A)
    enrollment(svc, 'true', None, ADMIN_A)
    for role in ('authenticated', 'anon'):
        m.q(f"reset role; select set_config('request.jwt.claim.sub', '{ADMIN_A}', false); set role {role}")
        for sql in (
            'select count(*) from public.program_chapter_listings',
            'select count(*) from public.program_enrollment',
            f"insert into public.program_chapter_listings(channel_id, circle_id) values ('{PROGRAM}','{CH[4]}')",
            f"update public.program_chapter_listings set published=false where channel_id='{PROGRAM}'",
            f"delete from public.program_chapter_listings where channel_id='{PROGRAM}'",
            f"update public.program_enrollment set is_open=false where channel_id='{PROGRAM}'",
            f"insert into public.program_enrollment(channel_id) values ('{OTHER}')",
        ): m.q(sql, expect='42501')
    ok('a signed-in member and a signed-out visitor are refused every read and write on both tables (42501)', True)
    ok('the service role reads and writes both', svc.q('select count(*) from public.program_chapter_listings') == '3' and svc.q('select is_open from public.program_enrollment') == 't')

    # ── what the tables refuse ──
    svc.q(f"insert into public.program_chapter_listings(channel_id, circle_id) values ('{PROGRAM}','{CH[0]}')", expect='23505')
    svc.q(f"insert into public.program_chapter_listings(channel_id, circle_id, position) values ('{PROGRAM}','{CH[5]}',-1)", expect='23514')
    svc.q(f"insert into public.program_chapter_listings(channel_id, circle_id, note) values ('{PROGRAM}','{CH[5]}','{'x' * 161}')", expect='23514')
    svc.q(f"insert into public.program_chapter_listings(channel_id, circle_id) values ('{PROGRAM}','{uid(999)}')", expect='23503')
    svc.q(f"insert into public.program_chapter_listings(channel_id, circle_id) values ('{uid(998)}','{CH[5]}')", expect='23503')
    svc.q(f"update public.program_enrollment set note='{'x' * 201}' where channel_id='{PROGRAM}'", expect='23514')
    svc.q(f"insert into public.program_enrollment(channel_id) values ('{PROGRAM}')", expect='23505')
    ok('one row per Chapter and one per Program; a bad position, an over-long line and an unknown Circle or Program are refused', True)
    ok('a Circle can be a Chapter of two Programs, listed separately',
       svc.q(f"insert into public.program_chapter_listings(channel_id, circle_id, published) values ('{OTHER}','{CH[0]}',false) returning published") == 'f'
       and svc.q(f"select published from public.program_chapter_listings where channel_id='{PROGRAM}' and circle_id='{CH[0]}'") == 't')

    # ── two managers reorder at the same moment ──
    def unsorted_round():
        try: together([lambda: write_order(a, [CH[1], CH[0], CH[2]], ADMIN_A, sort=False), lambda: write_order(b, [CH[0], CH[2], CH[1]], ADMIN_B, sort=False)]); return False
        except AssertionError as e: return str(e).startswith('40P01')
    ok('DEFECT SHOWN: rows sent in the order they describe can deadlock two managers (40P01) within 200 rounds',
       any(unsorted_round() for _ in range(200)))
    whole = True
    for i in range(ROUNDS * 10):
        x, y = [CH[1], CH[0], CH[2]], [CH[0], CH[2], CH[1]]
        together([lambda: write_order(a, x, ADMIN_A), lambda: write_order(b, y, ADMIN_B)])
        got = [r[0] for r in svc.rows(f"select circle_id from public.program_chapter_listings where channel_id='{PROGRAM}' order by position, circle_id")]
        who = svc.rows(f"select distinct updated_by from public.program_chapter_listings where channel_id='{PROGRAM}'")
        whole = whole and got in (x, y) and len(who) == 1
    ok(f'two managers saving two orders at the same moment leave exactly one of them, whole, with no deadlock, {ROUNDS * 10} rounds', whole)

    # ── reordering never changes what is listed ──
    set_listed(svc, CH[1], 'false', ADMIN_A)
    svc.q(f"update public.program_chapter_listings set note='Tuesdays by the lake' where channel_id='{PROGRAM}' and circle_id='{CH[2]}'")
    write_order(svc, [CH[2], CH[1], CH[0]], ADMIN_B)
    ok('saving an order keeps each Chapter hidden or listed, and keeps its line',
       svc.rows(f"select circle_id, published, note from public.program_chapter_listings where channel_id='{PROGRAM}' order by position")
       == [(CH[2], 't', 'Tuesdays by the lake'), (CH[1], 'f', None), (CH[0], 't', None)])

    # ── list and hide at the same moment ──
    settled = True
    for i in range(ROUNDS):
        together([lambda: set_listed(a, CH[3], 'true', ADMIN_A), lambda: set_listed(b, CH[3], 'false', ADMIN_B)])
        settled = settled and svc.q(f"select count(*) from public.program_chapter_listings where channel_id='{PROGRAM}' and circle_id='{CH[3]}'") == '1'
        svc.q(f"delete from public.program_chapter_listings where channel_id='{PROGRAM}' and circle_id='{CH[3]}'")
    ok(f'list and hide pressed at the same moment on a Chapter with no row leave one row, never two and never an error, {ROUNDS} rounds', settled)

    # ── closing enrollment ──
    ok('while enrollment is open a Chapter with no row is listed, and a hidden one is not', listed_ids(svc) == [CH[2], CH[0], CH[3], CH[4], CH[5]], listed_ids(svc))
    # The app pins what is listed now (CH[3], CH[4] have no row), THEN closes. CH[5] arrives in between.
    pin(svc, [CH[3], CH[4]], ADMIN_A)
    enrollment(svc, 'false', 'We open again in spring.', ADMIN_A)
    ok('closing keeps every Chapter that was listed, keeps the hidden one hidden, and a late arrival waits',
       listed_ids(svc) == [CH[2], CH[0], CH[3], CH[4]], listed_ids(svc))
    pin(svc, [CH[1]], ADMIN_A)
    ok('pinning never re-lists a Chapter a manager hid', svc.q(f"select published from public.program_chapter_listings where channel_id='{PROGRAM}' and circle_id='{CH[1]}'") == 'f')
    safe = True
    for i in range(ROUNDS):
        svc.q(f"delete from public.program_chapter_listings where channel_id='{PROGRAM}' and circle_id='{CH[5]}'")
        enrollment(svc, 'true', None, ADMIN_A)
        # One manager closes (pin what they saw, then flip) while the other decides to keep the newcomer off.
        together([lambda: (pin(a, [CH[5]], ADMIN_A), enrollment(a, 'false', None, ADMIN_A)), lambda: set_listed(b, CH[5], 'false', ADMIN_B)])
        rows = svc.rows(f"select published from public.program_chapter_listings where channel_id='{PROGRAM}' and circle_id='{CH[5]}'")
        safe = safe and len(rows) == 1 and svc.q('select is_open from public.program_enrollment') == 'f'
    ok(f'closing while a second manager decides on the same Chapter leaves one decision and a closed Program, {ROUNDS} rounds', safe)
    together([lambda: enrollment(a, 'true', None, ADMIN_A), lambda: enrollment(b, 'false', 'Back soon.', ADMIN_B)])
    ok('open and close pressed at the same moment leave one row with a matching line',
       svc.rows('select is_open, note from public.program_enrollment') in ([('t', None)], [('f', 'Back soon.')]))

    # ── clean-up ──
    svc.q(f"reset role; delete from public.profiles where id='{ADMIN_B}'; set role service_role")
    ok('removing a manager keeps their decisions and clears the name on them',
       svc.q(f"select count(*) from public.program_chapter_listings where updated_by='{ADMIN_B}'") == '0'
       and int(svc.q(f"select count(*) from public.program_chapter_listings where channel_id='{PROGRAM}'")) >= 5)
    svc.q(f"reset role; delete from public.circles where id='{CH[0]}'; set role service_role")
    ok('deleting a Circle removes its listing on every Program', svc.q(f"select count(*) from public.program_chapter_listings where circle_id='{CH[0]}'") == '0')
    svc.q(f"reset role; delete from public.topical_channels where id='{PROGRAM}'; set role service_role")
    ok('deleting a Program removes its listings and its enrollment row, and leaves the Circles',
       svc.q(f"select count(*) from public.program_chapter_listings where channel_id='{PROGRAM}'") == '0'
       and svc.q('select count(*) from public.program_enrollment') == '0' and svc.q('select count(*) from public.circles') == '5')

    # ── rollback ──
    svc.q('reset role; drop table public.program_chapter_listings; drop table public.program_enrollment')
    ok('the rollback in the file header (two drops) leaves the Circles and Programs as they were',
       svc.q("select count(*) from pg_class where relname like 'program_%' and relkind='r'") == '0' and svc.q('select count(*) from public.circles') == '5')

print(f'\n{passed} checks passed on real PostgreSQL')
