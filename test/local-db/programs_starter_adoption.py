#!/usr/bin/env python3
"""Adopting a Frequency Starter on real PostgreSQL 17: two clients press the button at the same
moment, a write is interrupted, the Host edits the draft and tries again.
Run: PGFIX_DIR=<path-b>/bin python3 test/local-db/programs_starter_adoption.py

What is real here: the circles and memberships tables (cut verbatim from *_hierarchy_v2.sql), the
'draft' status migration and the whole Starter Circles schema migration (circle_templates,
circle_profiles, circles.origin_template_id and the draft row policies). The unique circles.slug,
the circle_profiles primary key, the unique (profile_id, circle_id) membership and the draft read
policies decide every result below.

What is MIRRORED: adopt() repeats, one transaction per statement as the service-role client sends
them, the Program branch of remixTemplate in lib/circles/remix.ts, including its slug: the first 20
hex characters of sha256 over JSON [spaceId, templateId, profileId]. The TypeScript is covered by
lib/circles/program-remix.test.ts and app/(main)/academy/actions.test.ts.

What is STUBBED: profiles, hubs, spaces and platform_flags hold only the columns touched here;
circles.hub_id is made optional, circles.space_id is added and row security is switched on for
circles, as other migrations do. Membership read policies are not loaded, so nothing is claimed about them. The enum
types are created with the values the repo defines. Authorization is not exercised here: the action
decides who may adopt (see lib/programs/academy-authz.test.ts)."""
import hashlib, json, os, sys, threading
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
MIG = Path(ROOT, 'supabase/migrations')
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
EDITOR, SECOND, VISITOR, TEACHER = uid(1), uid(2), uid(3), uid(4)   # Sample Studio editor, a second editor, a visitor, a Frequency teacher
AUTH = {EDITOR: uid(101), SECOND: uid(102), VISITOR: uid(103), TEACHER: uid(104)}
NORTH, SOUTH, HOME_SPACE = uid(10), uid(11), uid(12)                # Sample Studio North, Sample Studio South, the Program's own Space
STARTER, HOME = uid(20), uid(21)
ROUNDS = 12

passed = 0
def ok(name, cond, got=None):
    global passed
    if not cond: raise AssertionError(f'{name}: {got}')
    passed += 1; print('ok ', name)

STUBS = """
create type community_role as enum ('member', 'crew', 'host', 'guide', 'mentor');
create type group_status as enum ('forming','active','inactive','archived');
create type circle_type as enum ('in-person','online');
create type membership_status as enum ('active','pending','inactive');
create table public.profiles (id uuid primary key, auth_user_id uuid unique, display_name text);
create table public.hubs (id uuid primary key default gen_random_uuid());
create table public.spaces (id uuid primary key, name text);
create table public.platform_flags (key text primary key, value boolean);
create function public.get_my_profile_id() returns uuid language sql stable security definer as
  $f$ select id from public.profiles where auth_user_id = auth.uid() $f$;
create function public.get_my_role() returns community_role language sql stable as $f$ select 'member'::community_role $f$;
"""
LATER = """alter table public.circles alter column hub_id drop not null;
alter table public.circles add column space_id uuid references public.spaces(id);
alter table public.circles enable row level security;"""
GRANTS = """grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
alter role service_role bypassrls;"""

def cut(suffix, start, end):
    files = [p for p in MIG.glob('*.sql') if p.stem.split('_', 1)[1] == suffix]
    assert len(files) == 1, (suffix, files)
    sql = files[0].read_text(); a = sql.index(start)
    return sql[a:sql.index(end, a) + len(end)]

def together(jobs):
    out = [None] * len(jobs); gate = threading.Barrier(len(jobs))
    def run(i):
        gate.wait()
        try: out[i] = jobs[i]()
        except Exception as e: out[i] = e
    ts = [threading.Thread(target=run, args=(i,)) for i in range(len(jobs))]
    [t.start() for t in ts]; [t.join() for t in ts]
    return out

def draft_slug(space, template, profile, starter='wildheart'):
    key = json.dumps([space, template, profile], separators=(',', ':'))
    return f"{starter}-{hashlib.sha256(key.encode()).hexdigest()[:20]}"

class Refused(Exception): pass

def adopt(c, space, profile, stop_after=None, resume_only=False):
    """mirror: remixTemplate({ program }) in lib/circles/remix.ts. Returns the draft's id."""
    slug = draft_slug(space, STARTER, profile)
    circle = None
    conflict = resume_only
    if not resume_only:
        try:
            circle = c.q(f"""insert into public.circles(name, about, type, member_cap, status, slug, host_id, member_count, primary_pillar, origin_template_id, space_id)
              select name, one_liner, 'in-person', 10, 'draft', '{slug}', '{profile}', 0, primary_pillar, id, '{space}' from public.circle_templates where id='{STARTER}' returning id""")
        except AssertionError as e:
            if not str(e).startswith('23505'): raise
            conflict = True
    if conflict:
        circle = c.q(f"""select id from public.circles where slug='{slug}' and host_id='{profile}' and space_id='{space}'
          and origin_template_id='{STARTER}' and status='draft'""")
        if circle is None: raise Refused('Check your Space’s Circles before starting this Program again.')
    if stop_after == 'circle': return circle
    c.q(f"""insert into public.circle_profiles(circle_id, pillars_inside, meetup, gathering, thread, format, size_label, agreements, remix_options, editor_notes)
      select '{circle}', pillars_inside, meetup, gathering, thread, format, size_label, agreements, remix_options, callouts from public.circle_templates where id='{STARTER}'
      on conflict (circle_id) do nothing""")
    if stop_after == 'profile': return circle
    c.q(f"""insert into public.memberships(profile_id, circle_id, status, volunteer_role) values ('{profile}','{circle}','active','host')
      on conflict (profile_id, circle_id) do nothing""")
    return circle

count = lambda c, sql: int(c.q('select count(*) from ' + sql))

with pgfix.database() as db:
    svc = db.client(); clients = [db.client() for _ in range(4)]
    svc.q(STUBS)
    svc.q(cut('hierarchy_v2', 'CREATE TABLE circles (', 'UNIQUE (profile_id, circle_id)\n);'))
    db.migration(svc, 'starter_circles_0_draft_status', ROOT)
    svc.q(LATER)
    db.migration(svc, 'starter_circles_1_schema', ROOT)
    svc.q(GRANTS)
    for p, name in ((EDITOR, 'Sample Editor'), (SECOND, 'Second Editor'), (VISITOR, 'Sample Visitor'), (TEACHER, 'Sample Teacher')):
        svc.q(f"insert into public.profiles values ('{p}', '{AUTH[p]}', '{name}')")
    svc.q(f"insert into public.spaces values ('{NORTH}','Sample Studio North'), ('{SOUTH}','Sample Studio South'), ('{HOME_SPACE}','Program Home')")
    svc.q(f"""insert into public.circle_templates(id, slug, name, primary_pillar, identity, audience, card, one_liner, meetup, agreements, is_active)
      values ('{STARTER}','wildheart','Wildheart','spirit','A circle','Anyone','Come sit','A weekly circle', '{{"plan":"original"}}', '["Be kind"]', true)""")
    # The Program's home Circle, with people in it. Nothing of it may reach an adopter's draft.
    svc.q(f"insert into public.circles(id, name, slug, host_id, status, space_id, origin_template_id) values ('{HOME}','Wildheart Home','wildheart-home','{TEACHER}','active','{HOME_SPACE}','{STARTER}')")
    svc.q(f"insert into public.memberships(profile_id, circle_id, volunteer_role) values ('{TEACHER}','{HOME}','host'), ('{VISITOR}','{HOME}',null)")
    for c in [svc] + clients: c.q('set role service_role')

    # ── Two and four clients adopt the same Starter for the same Space at the same moment ───────
    for r in range(ROUNDS):
        p = uid(1000 + r)
        svc.q(f"insert into public.profiles values ('{p}', '{uid(5000 + r)}', 'Sample Editor {r}')")
        got = together([lambda c=c: adopt(c, NORTH, p) for c in clients])
        bad = [g for g in got if isinstance(g, Exception)]
        state = (len(set(got)), count(svc, f"public.circles where host_id='{p}'"),
                 count(svc, f"public.circle_profiles where circle_id='{got[0]}'"), count(svc, f"public.memberships where circle_id='{got[0]}'"))
        if bad or state != (1, 1, 1, 1): raise AssertionError((r, bad, state))
    ok(f'four clients adopting at once converge on one draft, one profile and one Host membership ({ROUNDS} rounds)', True)

    # ── The draft: private, the adopter's, and nobody else in it ────────────────────────────────
    draft = adopt(clients[0], NORTH, EDITOR)
    row = svc.rows(f"select status, host_id, space_id, origin_template_id, member_count from public.circles where id='{draft}'")[0]
    ok('the adopted Circle is a draft owned by the editor in their Space', row == ('draft', EDITOR, NORTH, STARTER, '0'), row)
    ok('the only person in the draft is its Host', svc.rows(f"select profile_id, volunteer_role from public.memberships where circle_id='{draft}'") == [(EDITOR, 'host')])
    ok('nobody from the Program’s home Circle was copied', count(svc, f"public.memberships where circle_id='{draft}' and profile_id in ('{TEACHER}','{VISITOR}')") == 0)
    ok('the home Circle keeps its own two people', count(svc, f"public.memberships where circle_id='{HOME}'") == 2)
    m = db.client()
    def as_member(profile): m.q(f"reset role; select set_config('request.jwt.claim.sub', '{AUTH[profile]}', false); set role authenticated")
    as_member(VISITOR)
    ok('another signed-in member cannot read the draft or its plan',
       (count(m, f"public.circles where id='{draft}'"), count(m, f"public.circle_profiles where circle_id='{draft}'")) == (0, 0))
    as_member(SECOND)
    ok('an editor of the same Space who did not adopt it cannot read it either', count(m, f"public.circles where id='{draft}'") == 0)
    as_member(EDITOR)
    ok('the adopter reads their own draft and its plan', (count(m, f"public.circles where id='{draft}'"), count(m, f"public.circle_profiles where circle_id='{draft}'")) == (1, 1))

    # ── Edits survive a retry ────────────────────────────────────────────────────────────────────
    svc.q(f"""update public.circle_profiles set meetup = '{{"plan":"my revised meetup"}}' where circle_id='{draft}'""")
    svc.q(f"update public.circles set name = 'Wildheart Thursdays' where id='{draft}'")
    again = together([lambda c=c: adopt(c, NORTH, EDITOR) for c in clients[:2]])
    ok('a retry from two clients returns the same draft', set(again) == {draft}, again)
    ok('the Host’s edits are still there after the retry',
       svc.rows(f"select c.name, p.meetup->>'plan' from public.circles c join public.circle_profiles p on p.circle_id=c.id where c.id='{draft}'") == [('Wildheart Thursdays', 'my revised meetup')])

    # ── An interrupted setup is resumed, not duplicated ─────────────────────────────────────────
    half = adopt(clients[0], SOUTH, EDITOR, stop_after='circle')
    ok('a write that stopped after the Circle left no plan and no Host membership',
       (count(svc, f"public.circle_profiles where circle_id='{half}'"), count(svc, f"public.memberships where circle_id='{half}'")) == (0, 0))
    resumed = together([lambda c=c: adopt(c, SOUTH, EDITOR) for c in clients[:2]])
    ok('the retry finishes the same draft', set(resumed) == {half}, resumed)
    ok('with one plan, one Host membership and still one draft for that Space',
       (count(svc, f"public.circle_profiles where circle_id='{half}'"), count(svc, f"public.memberships where circle_id='{half}'"),
        count(svc, f"public.circles where host_id='{EDITOR}' and space_id='{SOUTH}'")) == (1, 1, 1))
    ok('a Space at its Circle limit can still finish that draft (resume only)', adopt(clients[1], SOUTH, EDITOR, resume_only=True) == half)
    try: adopt(clients[1], SOUTH, SECOND, resume_only=True); refused = False
    except Refused: refused = True
    ok('and cannot open a new one (resume only, nothing to resume)', refused and count(svc, f"public.circles where host_id='{SECOND}'") == 0)

    # ── Separate Spaces and separate Hosts stay separate ────────────────────────────────────────
    other = adopt(clients[2], NORTH, SECOND)
    ok('a second editor of the same Space gets their own draft', other not in (draft, half) and count(svc, f"public.circles where space_id='{NORTH}' and host_id in ('{EDITOR}','{SECOND}')") == 2)
    ok('the same editor’s two Spaces hold two different drafts', draft != half)

    # ── A draft that was published or handed over is never reopened as a draft ──────────────────
    svc.q(f"update public.circles set status='active' where id='{draft}'")
    try: adopt(clients[0], NORTH, EDITOR); refused = False
    except Refused: refused = True
    ok('adopting again after publishing is refused and creates nothing',
       refused and count(svc, f"public.circles where host_id='{EDITOR}' and space_id='{NORTH}'") == 1)
    ok('the published Circle is unchanged', svc.q(f"select status from public.circles where id='{draft}'") == 'active')

print(f'{passed} checks passed on real PostgreSQL')
