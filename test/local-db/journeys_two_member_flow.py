#!/usr/bin/env python3
"""Journeys on real PostgreSQL 17, as TWO SYNTHETIC SESSIONS: Sample Author publishes a membership
Journey, Local Member enrols, resumes on a second device, has their access revoked (the membership
is cancelled, then the Space is suspended), keeps every completed lesson, and has access restored.
Run: PGFIX_DIR=<path-b>/bin python3 test/local-db/journeys_two_member_flow.py

This is the membership path. The paid path (order, refund, second order) is
journeys_access_progress.py beside this file.

A SESSION here is one signed-in person with two database clients:
  .me      the signed-in role with that person's sign-in id, so the repo's row policies decide what
           they can read and write, exactly as in their browser
  .server  the app's server acting for that person after its own checks (the service role)
No browser, cookie or HTTP request is involved, and nothing here proves a rendered page.

What is real: the repo's migrations for journey_plans, journey_plan_items, journey_plan_adoptions,
journey_lesson_progress, journey_enrollments, journey_drip_sends, space_membership_tiers and
space_memberships; the Journey membership-rule column; and the Journeys proposal
20270402070000 (publish and seats under one lock). Constraints, row policies and locks decide.

What is FAKED: joining and cancelling a membership are hand-written row changes (Path A owns
lib/spaces/memberships.ts and billing). spaces is a stub with the columns read here, and
journey_plans.space_id and journey_plan_adoptions.order_id are added by hand (their migrations
alter other tables or need the whole commerce schema).

What is SIMULATED: statements marked "mirror" repeat the reads the app's TypeScript makes
(lib/journeys/tier-gate.ts, access-boundaries.ts, entry-door.ts, drip-sends.ts). The app's own
decisions are covered by the vitest files beside that code. The clock is CONTROLLED: every date is
a fixed value written into a row, and no notice is delivered anywhere (the ledger row is the sink)."""
import os, sys, threading
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
AUTHOR, MEMBER, VISITOR = uid(1), uid(2), uid(3)   # Sample Author, Local Member, Sample Visitor
AUTH = {AUTHOR: uid(101), MEMBER: uid(102), VISITOR: uid(103)}
STUDIO, SECOND = uid(11), uid(12)                   # Sample Studio, a second Space
GOLD, SILVER, OTHER_TIER = uid(15), uid(16), uid(17)
PLAN, DRAFT2 = uid(20), uid(29)
WEEKS = [uid(21), uid(22), uid(23), uid(24)]
L1, L2, L3 = uid(31), uid(32), uid(33)
FIRST_DAY = '2026-01-05 09:00:00+00'                # the controlled clock: the day the member enrols

passed = 0
def ok(name, cond, got=None):
    global passed
    if not cond: raise AssertionError(f'{name}: {got}')
    passed += 1; print('ok ', name)

STUBS = """
create table public.profiles (id uuid primary key, auth_user_id uuid unique, display_name text);
create table public.practices (id uuid primary key default gen_random_uuid());
create table public.domains (id uuid primary key default gen_random_uuid());
create table public.circles (id uuid primary key default gen_random_uuid());
create table public.events (id uuid primary key default gen_random_uuid());
create table public.spaces (id uuid primary key, type text not null default 'business', name text, status text not null default 'active');
create function public.get_my_profile_id() returns uuid language sql stable security definer as
  $f$ select id from public.profiles where auth_user_id = auth.uid() $f$;
create function public.get_my_role() returns text language sql stable as $f$ select 'member'::text $f$;
"""
SCHEMA = ['journey_plans', 'journey_plan_adoptions', 'journey_lesson_blocks', 'journeys_v2', 'journey_settings_attributes',
          'journey_drip_sends', 'space_memberships', 'journey_space_tier_gate', 'journey_capacity_locked_writes']
AFTER = """alter table public.journey_plans add column if not exists space_id uuid references public.spaces(id) on delete cascade;
alter table public.journey_plan_adoptions add column if not exists order_id uuid;  -- from Path A's commerce_fulfillment_continuity; null here (no order)
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
alter role service_role bypassrls;"""

class Session:
    """One signed-in person: their own browser role, and the app's server acting for them."""
    def __init__(self, db, profile):
        self.profile, self.me, self.server = profile, db.client(), db.client()
        self.me.q(f"select set_config('request.jwt.claim.sub', '{AUTH[profile]}', false); set role authenticated")
        self.server.q('set role service_role')

def race(clients, sqls):
    out = [None] * len(clients); gate = threading.Barrier(len(clients))
    def run(i):
        gate.wait()
        try: out[i] = clients[i].q(sqls[i])
        except AssertionError as e: out[i] = 'err ' + str(e)[:5]
    ts = [threading.Thread(target=run, args=(i,)) for i in range(len(clients))]
    [t.start() for t in ts]; [t.join() for t in ts]
    return out

# mirror: checkJourneyTier (lib/journeys/tier-gate.ts): what the Journey page and the enrol POST ask
GATE = f"""select case
  when p.space_tier_id is null then 'open'
  when s.id is null or s.status <> 'active' then 'closed'
  when m.tier_id is null then 'join first'
  when m.tier_id <> p.space_tier_id then 'wrong membership'
  else 'open' end
from public.journey_plans p
left join public.spaces s on s.id = p.space_id
left join public.space_memberships m on m.space_id = p.space_id and m.member_profile_id = '%s' and m.status = 'active'
where p.id = '{PLAN}'"""
# mirror: loadJourneyEntryFacts (lib/journeys/entry-door.ts): a live access record AND, for a
# membership Journey not bought with an order, a current membership in an active Space
# (closedJourneyIds, lib/journeys/access-boundaries.ts)
DOOR = f"""select coalesce(a.active, false) and (
    p.space_tier_id is null or a.order_id is not null
    or (s.status = 'active' and exists (select 1 from public.space_memberships m
        where m.space_id = p.space_id and m.member_profile_id = '%s' and m.status = 'active' and m.tier_id = p.space_tier_id)))
from public.journey_plans p
left join public.spaces s on s.id = p.space_id
left join public.journey_plan_adoptions a on a.plan_id = p.id and a.profile_id = '%s'
where p.id = '{PLAN}'"""
door = lambda c, who: c.q(DOOR % (who, who)) == 't'
# mirror: completeLesson (lib/journey-plans.ts), a PostgREST upsert on (profile_id, item_id)
complete = lambda who, item: (f"insert into public.journey_lesson_progress(profile_id, plan_id, item_id) values ('{who}','{PLAN}','{item}') "
                              "on conflict (profile_id, item_id) do update set plan_id = excluded.plan_id returning 1")
# mirror: the next lesson (lib/journeys/tree.ts currentLessonId)
NEXT = (f"select i.id from public.journey_plan_items i join public.journey_plan_items ph on ph.id = i.parent_id "
        f"where i.plan_id = '{PLAN}' and i.block_type = 'lesson' and not exists (select 1 from public.journey_lesson_progress p "
        f"where p.item_id = i.id and p.profile_id = '%s') order by ph.sort_order, i.sort_order limit 1")
publish = lambda plan, cap: f"select public.journey_publish_within_cap('{plan}','unlisted',{cap},'{STUDIO}')->>'status'"
take_seat = lambda who: f"select public.journey_seats_take_within_cap('{PLAN}', array['{who}']::uuid[], 25, 'journey', null)->>'status'"
# mirror: unlockedPhaseCount (lib/journeys/schedule.ts) with a 7-day interval and four weeks
weeks_open = lambda day: (f"select least(4, floor(extract(epoch from ('{day}'::timestamptz - started_at)) / (7 * 86400)) + 1)::int "
                          f"from public.journey_enrollments where profile_id='{MEMBER}' and plan_id='{PLAN}'")
def claim(seat, due):
    """mirror: the runner's claim (lib/journeys/drip-sends.ts): every due week in one insert that
    ignores rows already there; the newest is 'sending', the rest 'skipped'. Returns the weeks won."""
    newest = max(due)
    rows = ','.join(f"('{seat}','{PLAN}','{MEMBER}',{w},'{'sending' if w == newest else 'skipped'}')" for w in due)
    return (f"with won as (insert into public.journey_drip_sends(enrollment_id, plan_id, profile_id, phase_index, status) values {rows} "
            f"on conflict (enrollment_id, phase_index) do nothing returning phase_index, status) "
            f"select coalesce(string_agg(phase_index || ':' || status, ',' order by phase_index), 'nothing') from won")

with pgfix.database() as db:
    setup = db.client()
    setup.q(STUBS)
    for name in SCHEMA: db.migration(setup, name, ROOT)
    setup.q(AFTER)
    for p, name in ((AUTHOR, 'Sample Author'), (MEMBER, 'Local Member'), (VISITOR, 'Sample Visitor')):
        setup.q(f"insert into public.profiles values ('{p}', '{AUTH[p]}', '{name}')")
    setup.q(f"insert into public.spaces(id, name) values ('{STUDIO}','Sample Studio'), ('{SECOND}','Second Space')")
    setup.q(f"""insert into public.space_membership_tiers(id, space_id, name) values
      ('{GOLD}','{STUDIO}','Gold'), ('{SILVER}','{STUDIO}','Silver'), ('{OTHER_TIER}','{SECOND}','Gold')""")
    author, member, visitor = Session(db, AUTHOR), Session(db, MEMBER), Session(db, VISITOR)
    phone = Session(db, MEMBER)   # the member's second device: the same person, a separate session
    svc = author.server

    # ── 1. The author drafts a four-week Journey for Sample Studio's Gold membership ───────────────
    svc.q(f"insert into public.journey_plans(id, slug, title, author_id, space_id, space_tier_id) values ('{PLAN}','first-light','First Light','{AUTHOR}','{STUDIO}','{GOLD}')")
    svc.q("insert into public.journey_plan_items(id, plan_id, parent_id, block_type, title, sort_order, body) values " + ','.join(
        [f"('{w}','{PLAN}',null,'phase','Week {i + 1}',{i},null)" for i, w in enumerate(WEEKS)] +
        [f"('{L1}','{PLAN}','{WEEKS[0]}','lesson','Open the door',0,'Words of lesson one.')",
         f"('{L2}','{PLAN}','{WEEKS[0]}','lesson','Walk through',1,'Words of lesson two.')",
         f"('{L3}','{PLAN}','{WEEKS[1]}','lesson','Keep going',0,'Words of lesson three.')"]))
    ok("author session: reads their own draft and its seven blocks", author.me.q("select count(*) from public.journey_plan_items") == '7')
    ok("member session: cannot see the draft or any lesson of it", member.me.q("select (select count(*) from public.journey_plans) + (select count(*) from public.journey_plan_items)") == '0')
    member.me.q(f"update public.journey_plans set visibility='unlisted' where id='{PLAN}'")
    ok("member session: cannot publish the author's draft", svc.q(f"select visibility from public.journey_plans where id='{PLAN}'") == 'private')

    # ── 2. Publish, through the locked writer, from the author's session ───────────────────────────
    svc.q(f"insert into public.journey_plans(id, slug, title, author_id, space_id) values ('{DRAFT2}','second-light','Second Light','{AUTHOR}','{STUDIO}')")
    got = race([author.server, db.client()], [publish(PLAN, 1), publish(PLAN, 1)])
    ok('author session: Publish pressed twice at once publishes once', sorted(got) == ['already_published', 'published'], got)
    ok("author session: the Space's one free place is used, so a second draft is refused", svc.q(publish(DRAFT2, 1)) == 'over_cap')
    ok('member session: a by-link Journey is not readable through the row policy (the server serves it by its link)', member.me.q("select count(*) from public.journey_plan_items") == '0')
    ok('author session: listing it in the library takes no second place, even at the allotment',
       svc.q(f"select public.journey_publish_within_cap('{PLAN}','public',1,'{STUDIO}')->>'status'") == 'already_published')
    ok('member session: now reads the published Journey and its lessons', member.me.q("select count(*) from public.journey_plan_items") == '7')
    ok('member session: still cannot read the second, unpublished draft', member.me.q(f"select count(*) from public.journey_plans where id='{DRAFT2}'") == '0')

    # ── 3. The second member enrols. The membership is the way in. ─────────────────────────────────
    ok('member session: with no membership the page says join first', member.server.q(GATE % MEMBER) == 'join first')
    member.me.q(f"insert into public.space_memberships(space_id, member_profile_id, tier_id) values ('{STUDIO}','{MEMBER}','{GOLD}')", expect='42501')
    ok('member session: cannot hand themselves a membership', svc.q("select count(*) from public.space_memberships") == '0')
    svc.q(f"insert into public.space_memberships(space_id, member_profile_id, tier_id) values ('{STUDIO}','{MEMBER}','{GOLD}')")   # FAKED join
    svc.q(f"insert into public.space_memberships(space_id, member_profile_id, tier_id) values ('{STUDIO}','{VISITOR}','{SILVER}')")  # FAKED join, other tier
    ok('member session: a Gold member is offered Start', member.server.q(GATE % MEMBER) == 'open')
    ok('visitor session: a Silver member is told it is for another membership', visitor.server.q(GATE % VISITOR) == 'wrong membership')
    got = race([member.server, phone.server], [take_seat(MEMBER)] * 2)
    ok('member session: Start pressed on two devices at once takes one seat', sorted(got) == ['replayed', 'seated'], got)
    # mirror: adoptPlan's access record (lib/journey-plans.ts)
    member.server.q(f"insert into public.journey_plan_adoptions(plan_id, profile_id, active) values ('{PLAN}','{MEMBER}',true)")
    phone.server.q(f"insert into public.journey_plan_adoptions(plan_id, profile_id, active) values ('{PLAN}','{MEMBER}',true)", expect='23505')
    svc.q(f"update public.journey_enrollments set started_at='{FIRST_DAY}' where profile_id='{MEMBER}'")   # the controlled clock
    svc.q(f"update public.journey_plan_adoptions set adopted_at='{FIRST_DAY}' where profile_id='{MEMBER}'")
    seat = svc.q(f"select id from public.journey_enrollments where profile_id='{MEMBER}'")
    ok('one seat and one access record', svc.q("select (select count(*) from public.journey_enrollments) || '/' || (select count(*) from public.journey_plan_adoptions)") == '1/1')
    ok('the lesson door is open to the member', door(member.server, MEMBER))
    ok('and closed to the visitor, who never enrolled', not door(visitor.server, VISITOR))
    ok('the seat table is server-only: neither browser session reads a seat', member.me.q("select count(*) from public.journey_enrollments") == '0' and visitor.me.q("select count(*) from public.journey_enrollments") == '0')
    ok("member session: reads their own access record; the visitor's session reads nobody's", member.me.q("select count(*) from public.journey_plan_adoptions") == '1' and visitor.me.q("select count(*) from public.journey_plan_adoptions") == '0')
    visitor.me.q(f"insert into public.journey_plan_adoptions(plan_id, profile_id) values ('{PLAN}','{VISITOR}')", expect='42501')
    ok('visitor session: cannot write themselves an access record', svc.q("select count(*) from public.journey_plan_adoptions") == '1')

    # ── 4. Progress, and resuming on a second device ───────────────────────────────────────────────
    ok('the first lesson is offered first', member.server.q(NEXT % MEMBER) == L1)
    got = race([member.server, phone.server], [complete(MEMBER, L1)] * 2)
    ok('lesson one checked off on two devices at once is recorded once', got == ['1', '1'] and svc.q("select count(*) from public.journey_lesson_progress") == '1', got)
    first_done = svc.q(f"select completed_at from public.journey_lesson_progress where item_id='{L1}'")
    ok('second device: resumes at lesson two', phone.server.q(NEXT % MEMBER) == L2)
    ok('second device: the member reads their own progress through the row policy', phone.me.q("select count(*) from public.journey_lesson_progress") == '1')
    ok("author session and visitor session: cannot read the member's progress", author.me.q("select count(*) from public.journey_lesson_progress") == '0' and visitor.me.q("select count(*) from public.journey_lesson_progress") == '0')
    visitor.me.q(f"delete from public.journey_lesson_progress where profile_id='{MEMBER}'")
    ok("visitor session: cannot erase the member's progress", svc.q("select count(*) from public.journey_lesson_progress") == '1')
    ok('one week after the first day, week two has opened', svc.q(weeks_open('2026-01-12 10:00:00+00')) == '2')
    ok('the runner claims week two once, however many passes run', (svc.q(claim(seat, [1])), phone.server.q(claim(seat, [1]))) == ('1:sending', 'nothing'))
    svc.q(f"update public.journey_drip_sends set status='sent', sent_at='2026-01-12 10:00:00+00' where enrollment_id='{seat}' and phase_index=1")

    # ── 5. Access revoked: the membership is cancelled. Everything the member did stays. ───────────
    svc.q(f"update public.space_memberships set status='cancelled' where member_profile_id='{MEMBER}'")   # FAKED cancel
    ok('the lesson door closes on the next read, on both devices', not door(member.server, MEMBER) and not door(phone.server, MEMBER))
    ok('the Journey page says join first, and offers no Start', member.server.q(GATE % MEMBER) == 'join first')
    ok('the seat and the access record are untouched (nothing is deleted by a refusal)',
       svc.q(f"select (select count(*) from public.journey_enrollments where id='{seat}') || '/' || (select active from public.journey_plan_adoptions where profile_id='{MEMBER}')") == '1/true')
    ok('the completed lesson is still recorded, with its first completion time',
       svc.q(f"select completed_at from public.journey_lesson_progress where item_id='{L1}'") == first_done)
    ok('member session: still reads their own progress while access is off', member.me.q("select count(*) from public.journey_lesson_progress") == '1')
    ok('weeks three and four open on the clock while the door is closed', svc.q(weeks_open('2026-01-27 10:00:00+00')) == '4')
    ok('and the ledger holds only the notice sent before the cancellation (the runner writes nothing for a closed door)',
       svc.rows(f"select phase_index, status from public.journey_drip_sends where enrollment_id='{seat}'") == [('1', 'sent')])

    # ── 6. Access restored: the member rejoins. They pick up where they stopped. ───────────────────
    svc.q(f"insert into public.space_memberships(space_id, member_profile_id, tier_id) values ('{STUDIO}','{MEMBER}','{GOLD}')")   # FAKED rejoin
    svc.q(f"insert into public.space_memberships(space_id, member_profile_id, tier_id) values ('{STUDIO}','{MEMBER}','{GOLD}')", expect='23505')
    ok('one active membership (a second active row is refused by the database)', svc.q(f"select count(*) from public.space_memberships where member_profile_id='{MEMBER}' and status='active'") == '1')
    ok('the page offers the way in again and the lesson door opens', member.server.q(GATE % MEMBER) == 'open' and door(member.server, MEMBER))
    ok('Start pressed again takes no second seat', member.server.q(take_seat(MEMBER)) == 'replayed' and svc.q("select count(*) from public.journey_enrollments") == '1')
    ok('it is the same seat, counting its weeks from the first day', svc.q(f"select started_at = '{FIRST_DAY}'::timestamptz from public.journey_enrollments where id='{seat}'") == 't')
    ok('second device: resumes at lesson two, with lesson one still done', phone.server.q(NEXT % MEMBER) == L2 and svc.q("select count(*) from public.journey_lesson_progress") == '1')
    got = race([member.server, phone.server], [claim(seat, [2, 3])] * 2)
    ok('two runner passes at once after the return: ONE wins the newest week, so one catch-up notice',
       sorted(got) == ['2:skipped,3:sending', 'nothing'], got)
    ok('the ledger: week two sent before, week three skipped, week four the one notice',
       svc.rows(f"select phase_index, status from public.journey_drip_sends where enrollment_id='{seat}' order by 1") == [('1', 'sent'), ('2', 'skipped'), ('3', 'sending')])
    ok('a later pass has nothing left to claim', svc.q(claim(seat, [2, 3])) == 'nothing')

    # ── 7. Access revoked a second way: the Space is suspended. Restored when it is active again. ──
    svc.q(f"update public.spaces set status='suspended' where id='{STUDIO}'")
    ok('a suspended Space closes the lesson door', not door(member.server, MEMBER))
    ok('and the Journey page says closed, so no Start is offered for a door that would refuse', member.server.q(GATE % MEMBER) == 'closed')
    ok('progress survives the suspension', svc.q("select count(*) from public.journey_lesson_progress") == '1')
    member.server.q(complete(MEMBER, L1))
    svc.q(f"update public.spaces set status='active' where id='{STUDIO}'")
    ok('active again: the page and the door agree it is open', member.server.q(GATE % MEMBER) == 'open' and door(member.server, MEMBER))
    member.server.q(complete(MEMBER, L2))
    ok('the member carries on: lesson two done, lesson three (week two) next', phone.server.q(NEXT % MEMBER) == L3 and svc.q("select count(*) from public.journey_lesson_progress") == '2')
    ok('the first lesson still carries its first completion time', svc.q(f"select completed_at from public.journey_lesson_progress where item_id='{L1}'") == first_done)

    # ── 8. The second Space is never involved ──────────────────────────────────────────────────────
    ok("a Gold membership of the SECOND Space does not open Sample Studio's Journey", svc.q(
        f"insert into public.space_memberships(space_id, member_profile_id, tier_id) values ('{SECOND}','{VISITOR}','{OTHER_TIER}') returning 1") == '1'
        and visitor.server.q(GATE % VISITOR) == 'wrong membership' and not door(visitor.server, VISITOR))

print(f'\n{passed} checks passed on real PostgreSQL')
