#!/usr/bin/env python3
"""All Path B proposals and the joint private playback migration (supabase/migrations/20270402*) in ONE disposable PostgreSQL 17, in file order, twice.

Each app's own script loads only its own proposal on its own stubs. This one answers the question none
of them can: do they all apply together, does a second pass change nothing, and do the doors still
work when all of them are in force.

Run: PGFIX_DIR=<path-b>/bin python3 test/local-db/path_b_migrations_together.py

TO ADD A PROPOSAL: add its line to EXPECTED (the count is the length of that table, never a bare
number), put whatever it stands on in `under()`, and add at least one cross-app door check to the
last section. If it redefines something an earlier proposal made, on purpose, add it to REDEFINED
and say so in the migration's own header; anything else defined twice fails section 2.

REAL: every proposal in EXPECTED, and under them the first-visit fixture (test/first-visit/pg/base.sql
plus the repo migrations listed in test/first-visit/pg/schema.ts, read from that file so the two cannot
drift), set_space_preferences and circle_space_paid_members.
STUBBED: what the Circles proposals read that the fixture leaves out (memberships, posts, rooms, three
access helpers; for the members-only posts proposal also reactions, mentions, platform flags, Channel
links and three PostGIS stand-ins that only have to exist, with the repo's own can_see_circle,
post_scope_discoverable and is_member_of_circle_space cut from their files). Their behavior is proven in
circles_removal.py and circles_members_only_posts.py on the real policies. The Membership Card
proposals alter member_cards, so the three repo migrations that build that table (scanner_devices,
badge_requests, member_card_faces) are loaded REAL over one stub table, network_contacts. The Airwaves
proposal needs only profiles. The Programs proposals need zap_transactions and gem_transactions (in the
first-visit fixture), the repo's own challenge, completion, reward_grants and store tables (cut from
their files as programs_quest_settle.py does), and stub tables: journey_plans, journey_runs, journey_enrollments
(the Journeys capacity proposal is proven on the real ones in journeys_capacity_races.py) and topical_channels.
The Hunts proposals stand on the repo's fifteen Hunts migrations, loaded REAL. The Device Studio
proposals put their triggers on member_cards and scanner_devices, which the three card migrations
build. Nothing is applied anywhere else.
"""
import hashlib
import json
import os
import re
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
folder = os.environ.get('PGFIX_DIR', '')
if not (Path(folder) / 'pgfix.py').is_file():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, folder)
import pgfix  # noqa: E402

MIGRATIONS = ROOT / 'supabase/migrations'
PROPOSALS = sorted(MIGRATIONS.glob('20270402*.sql'))
FIRST_VISIT = ROOT / 'test/first-visit/pg'

CIRCLE_STUBS = """
create type public.membership_status as enum ('active','pending','inactive');
create type public.post_visibility as enum ('public','group','cluster','region');
alter table public.circles add column access text not null default 'open';
alter table public.spaces add column if not exists preferences jsonb;
create table public.space_memberships (id uuid primary key default gen_random_uuid(), space_id uuid, member_profile_id uuid, status text);
create table public.memberships (id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  circle_id uuid not null references public.circles(id) on delete cascade,
  status public.membership_status not null default 'active', unique (profile_id, circle_id));
create table public.posts (id uuid primary key default gen_random_uuid(), author_id uuid, body text, scope_id uuid,
  scope_space_id uuid, visibility public.post_visibility not null default 'public');
create table public.invite_links (id uuid primary key default gen_random_uuid(), circle_id uuid, created_by uuid, is_active boolean not null default true);
create table public.rooms (id uuid primary key default gen_random_uuid(), scope_id uuid, visibility text);
create table public.room_members (room_id uuid references public.rooms(id) on delete cascade, profile_id uuid, primary key (room_id, profile_id));
alter table public.posts enable row level security;
create policy "event_rsvps: read own" on public.event_rsvps for select using (profile_id = private.get_my_profile_id());
create or replace function private.get_my_circle_ids() returns uuid[] language sql stable security definer set search_path = '' as
  $$ select coalesce(array_agg(m.circle_id), '{}') from public.memberships m where m.profile_id = private.get_my_profile_id() and m.status = 'active' $$;
create or replace function private.is_space_member(uuid) returns boolean language sql stable as $$ select false $$;
create or replace function private.can_write_space_content(uuid) returns boolean language sql stable as $$ select false $$;
create or replace function private.is_banned_from_wall(uuid) returns boolean language sql stable as $$ select false $$;
"""

# What the Membership Card proposal stands on: the repo's own migrations, over the one table they
# reference that the first-visit fixture leaves out. card_lifecycle.py proves the lifecycle itself.
CARD_STUBS = "create table public.network_contacts (id uuid primary key default gen_random_uuid(), source text not null default 'manual');"
SEAT_STUBS = "create table if not exists public.network_central_admins (parent_space_id uuid not null, profile_id uuid not null, primary key (parent_space_id, profile_id));"
CARD_UNDER = ['scanner_devices', 'badge_requests', 'member_card_faces']

# What the members-only posts proposal (20270402040100) reads beyond CIRCLE_STUBS. The feed readers are
# `language sql`, so every column and function they name must exist when the proposal loads.
POST_STUBS = """
create type public.post_type as enum ('feed','note','announcement','poll','ask','system','space_update');
create type public.geography as (lng double precision, lat double precision);
create function public.st_makepoint(double precision, double precision) returns public.geography language sql immutable as $$ select row($1, $2)::public.geography $$;
create function public.st_setsrid(public.geography, integer) returns public.geography language sql immutable as $$ select $1 $$;
create function public.st_distance(public.geography, public.geography) returns double precision language sql immutable as $$ select 0::double precision $$;
create function public.get_my_hub_ids() returns uuid[] language sql stable as $$ select '{}'::uuid[] $$;
create function public.get_my_tuned_channel_ids() returns uuid[] language sql stable as $$ select '{}'::uuid[] $$;
alter table public.circles add column if not exists geog public.geography, add column if not exists unlisted boolean not null default false,
  add column if not exists topical_channel_id uuid;
alter table public.profiles add column if not exists is_system boolean not null default false;
alter table public.posts add column parent_id uuid, add column post_type public.post_type not null default 'feed',
  add column hidden_at timestamptz,
  add column is_pinned boolean not null default false, add column created_at timestamptz not null default now(),
  add column media_urls text[], add column reaction_count integer default 0, add column comment_count integer default 0,
  add column engagement_score numeric default 0;
create table public.circle_channels (circle_id uuid, topical_channel_id uuid);
create table public.platform_flags (key text primary key, value boolean not null);
create table public.post_reactions (id uuid primary key default gen_random_uuid(), post_id uuid references public.posts(id) on delete cascade,
  profile_id uuid, reaction_type text, unique (post_id, profile_id, reaction_type));
create table public.post_mentions (id uuid primary key default gen_random_uuid(), post_id uuid not null references public.posts(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade, unique (post_id, profile_id));
alter table public.post_reactions enable row level security;
alter table public.post_mentions enable row level security;
-- The first-visit fixture's public.get_my_circle_ids() answers "none" for everyone. The feed readers call it
-- unqualified, so here it answers from memberships, as the one in `private` (CIRCLE_STUBS) already does.
create or replace function public.get_my_circle_ids() returns uuid[] language sql stable security definer set search_path = '' as
  $$ select private.get_my_circle_ids() $$;
create policy "fixture: the permissive read the wall must survive" on public.posts for select using (true);
create policy "fixture: read" on public.post_reactions for select using (true);
create policy "fixture: read" on public.post_mentions for select using (true);
"""
# (file timestamp, function) for the repo's own helpers the feed readers call.
POST_UNDER = [('20270227000000', 'can_see_circle'), ('20270227000000', 'post_scope_discoverable'), ('20270345007700', 'is_member_of_circle_space')]

# What the Programs proposals stand on (20270402110100, 20270402110200): two stub tables, then the
# repo's own tables, cut from their files exactly as programs_quest_settle.py cuts them.
PROGRAM_STUBS = """
create table public.journey_plans (id uuid primary key, title text, author_id uuid, space_id uuid,
  visibility text not null default 'private', enroll_cap integer, updated_at timestamptz not null default now());
create table public.journey_runs (id uuid primary key, plan_id uuid);
create table public.journey_enrollments (id uuid primary key default gen_random_uuid(), plan_id uuid not null, profile_id uuid not null,
  run_id uuid, completed_at timestamptz);
create table public.topical_channels (id uuid primary key, name text);
"""
PROGRAM_CUTS = [
    ('gamification', 'CREATE TYPE achievement_tier', "CREATE TYPE challenge_difficulty AS ENUM ('easy', 'normal', 'hard', 'legendary');"),
    ('gamification', 'CREATE TABLE season_challenges', 'CREATE INDEX idx_challenge_progress_completed ON challenge_progress (completed_at) WHERE completed_at IS NOT NULL;'),
    ('reward_grants', None, None),
    ('quest_completion_model', 'CREATE TABLE IF NOT EXISTS public.journey_completions', "RLS: member reads own; writes service-role only. ADR-TBD.';"),
    ('quest_completion_model', 'ALTER TABLE public.season_challenges\n  ADD COLUMN IF NOT EXISTS journey_id', 'ON DELETE SET NULL;'),
    ('gem_store', 'CREATE TYPE store_category', 'CREATE INDEX idx_store_redemptions_item    ON store_redemptions (item_id);'),
]

# What the Hunts proposals (20270402120000, 20270402120100) stand on: the repo's own Hunts migrations, whole, in the
# order hunts_partner_withdrawal_finish.py loads them. profiles, spaces and nodes are in the fixture.
HUNT_UNDER = ['hunts_schema', 'hunt_runs', 'hunt_outbox', 'hunt_claim_apply', 'hunt_staff_review', 'hunt_rewards',
              'hunt_reward_redeem', 'hunt_claim_progress_guard', 'hunt_claim_hold', 'hunt_partner_state',
              'hunt_teams_editions', 'hunt_edition_grace', 'hunt_claim_choice_group', 'hunt_finished_keeps_collecting',
              'hunt_reward_finale_seat']

# Every proposal, in file order. The files on disk must be exactly these.
EXPECTED = {
    '20270402010000': 'QR Studio: a code is created within the cap',
    '20270402020000': 'Events: waitlist order and reminder reset',
    '20270402020100': 'Events: guest rejoin receipt and the RSVP feed',
    '20270402020200': 'Events: locked allowances for creating and answering',
    '20270402030000': 'Check-in: the door admits one person once',
    '20270402040000': 'Circles: member removals',
    '20270402040100': 'Circles: members-only posts stay in the Circle',
    '20270402040200': 'Circles: whoever runs a Circle reads it',
    '20270402040300': 'Circles: created and published within the cap',
    '20270402040400': 'Circles: whoever runs a Circle posts in it',
    '20270402040500': 'Circles: a transfer into a Space is counted',
    '20270402050000': 'Spotlight: a publish merges into the Space row',
    '20270402050100': 'Spotlight: a save needs an active Space',
    '20270402050200': 'Spotlight: a save needs a current seat',
    '20270402060000': 'Membership Card: replacement',
    '20270402060100': 'Membership Card: the Space switches a card back on',
    '20270402060200': 'Membership Card: a Space pause is not a revoke',
    '20270402070000': 'Journeys: publishing and seats within the cap',
    '20270402090000': 'Airwaves: saved episodes',
    '20270402110000': 'Programs: Zaps awarded on the member\'s day',
    '20270402110100': 'Programs: Quest rewards settle once',
    '20270402110200': 'Programs: Chapters and enrollment',
    '20270402110300': 'Programs: old unpaid claims are paid once',
    '20270402120000': 'Hunts: a run finishes in one command',
    '20270402120100': 'Hunts: an inactive venue Space closes its stops',
    '20270402130000': 'Device Studio: card and scanner caps',
    '20270402130100': 'Device Studio: the card cap also holds on switch-on',
    '20270402130200': 'Device Studio: one unfinished console card at a time',
    '20270404160200': 'Airwaves private recording access',
}

# The only things a later proposal may define again, each on purpose and documented in the later file:
# (kind, name) -> the proposals that define it, in order. The later file's header must name the earlier
# file. Anything else defined by two proposals is an accident and fails section 2, and so does an
# entry here that the files no longer bear out.
REDEFINED = {
    # 130000 checks the cap on a new card; 130100 replaces the body so it also runs on switch-on.
    ('function', 'member_cards_hold_cap'): ['20270402130000', '20270402130100'],
    # 120000 counts a withdrawn partner's stops as closed; 120100 also counts an inactive venue Space's.
    # (120100 also replaces hunt_claim_apply, which no proposal made: it comes from the Hunts migrations
    # in HUNT_UNDER, so it is not a second definition among proposals.)
    ('function', 'hunt_run_finish'): ['20270402120000', '20270402120100'],
    # 040200 lets whoever runs a Circle through the three readers that asked only for a membership row.
    ('function', 'private.holds_place_in_scope'): ['20270402040000', '20270402040200'],
    ('function', 'scoped_feed_for_viewer'): ['20270402040100', '20270402040200'],
    ('function', 'feed_for_viewer'): ['20270402040100', '20270402040200'],
}

failed = []


def check(label, got, want):
    good = got == want
    print(('PASS ' if good else 'FAIL ') + label + ('' if good else f': got {got!r}, wanted {want!r}'))
    if not good:
        failed.append(label)


def repo_sql(suffix):
    files = [f for f in MIGRATIONS.glob('*.sql') if f.stem.split('_', 1)[1] == suffix]
    assert len(files) == 1, (suffix, files)
    return files[0].read_text()


def cut(suffix, start, end):
    """Part of one repo migration, verbatim, from `start` through `end`. The whole file when both are None."""
    sql = repo_sql(suffix)
    if start is None:
        return sql
    at = sql.index(start)
    return sql[at:sql.index(end, at) + len(end)]


def repo_function(version, name):
    """One CREATE OR REPLACE FUNCTION statement from the migration with that timestamp, verbatim."""
    text = next(MIGRATIONS.glob(version + '*.sql')).read_text()
    found = re.search(r'create or replace function (?:public\.|private\.)?' + name + r'\s*\(.*?as (\$\w*\$).*?\1;', text, re.I | re.S)
    assert found, (version, name)
    return found.group(0)


def defined_by(path):
    """(kind, name) for everything one proposal creates. Triggers and policies are named with their table."""
    text = re.sub(r'--.*', '', path.read_text())
    bare = lambda name: name.lower().replace('"', '').removeprefix('public.')
    made = [('function', bare(n)) for n in re.findall(r'create (?:or replace )?function\s+([\w.]+)\s*\(', text, re.I)]
    made += [('trigger', bare(t) + '.' + n.lower()) for n, t in re.findall(r'create (?:constraint )?trigger\s+(\w+)\s.*?\son\s+([\w.]+)', text, re.I | re.S)]
    made += [('policy', bare(t) + '.' + bare(n)) for n, t in re.findall(r'create policy\s+("[^"]+"|\w+)\s+on\s+([\w.]+)', text, re.I)]
    made += [('table', bare(n)) for n in re.findall(r'create table (?:if not exists )?([\w.]+)', text, re.I)]
    made += [('index', bare(n)) for n in re.findall(r'create (?:unique )?index (?:concurrently )?(?:if not exists )?(\w+)', text, re.I)]
    return set(made)


def first_visit_lists():
    """The migration list and the single-statement shims, read from the harness's own loader."""
    text = (FIRST_VISIT / 'schema.ts').read_text()
    block = re.search(r'export const MIGRATIONS = \[(.*?)\] as const', text, re.S).group(1)
    names = re.findall(r"'([a-z0-9_]+)'", re.sub(r'//.*', '', block))
    shims = dict(re.findall(r"^\s+([a-z0-9_]+): '([^']+)',?$", text[text.index('const SHIMS'):], re.M))
    assert len(names) > 40 and len(shims) == 3, 'test/first-visit/pg/schema.ts changed shape; update this reader'
    return names, shims


def shape(c):
    """Everything a second pass could change: functions, triggers, policies, columns, constraints, indexes, grants."""
    return c.rows("""
      select 'function', p.oid::regprocedure::text, md5(pg_get_functiondef(p.oid)) || coalesce((select string_agg(x::text, ',' order by x::text) from unnest(p.proacl) x), '')
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public','private') and p.prokind = 'f'
      union all select 'trigger', c.relname || '.' || t.tgname, pg_get_triggerdef(t.oid)
        from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and not t.tgisinternal
      union all select 'policy', tablename || '.' || policyname, concat_ws('|', permissive, roles::text, cmd, qual, with_check)
        from pg_policies where schemaname = 'public'
      union all select 'column', table_name || '.' || column_name, concat_ws('|', data_type, is_nullable, column_default)
        from information_schema.columns where table_schema = 'public'
      union all select 'constraint', conrelid::regclass::text || '.' || conname, pg_get_constraintdef(oid)
        from pg_constraint where connamespace = 'public'::regnamespace
      union all select 'index', indexname, indexdef from pg_indexes where schemaname = 'public'
      union all select 'table', c.relname, concat_ws('|', c.relrowsecurity, (select string_agg(x::text, ',' order by x::text) from unnest(c.relacl) x))
        from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      order by 1, 2""")


def together(first, second, sql_first, sql_second):
    """Two sessions sent at the same moment. Returns each one's answer, or the SQLSTATE it was refused with."""
    out = {}

    def run(name, client, sql):
        try:
            out[name] = client.q(sql)
        except AssertionError as error:
            out[name] = str(error)[:5]

    threads = [threading.Thread(target=run, args=('a', first, sql_first)), threading.Thread(target=run, args=('b', second, sql_second))]
    for t in threads:
        t.start()
    for t in threads:
        t.join(20)
    return out['a'], out['b']


with pgfix.database() as db:
    a, b = db.client(), db.client()
    names, shims = first_visit_lists()
    a.q((FIRST_VISIT / 'base.sql').read_text())
    for name in names:
        db.migration(a, name, ROOT)
        if name in shims:
            a.q(shims[name])
    a.q(CIRCLE_STUBS)
    db.migration(a, 'set_space_preferences', ROOT)
    db.migration(a, 'circle_space_paid_members', ROOT)
    a.q(CARD_STUBS)
    a.q(SEAT_STUBS)
    for name in CARD_UNDER:
        db.migration(a, name, ROOT)
    a.q(POST_STUBS)
    for version, name in POST_UNDER:
        a.q(repo_function(version, name))
    a.q(PROGRAM_STUBS)
    for suffix, start, end in PROGRAM_CUTS:
        a.q(cut(suffix, start, end))
    for name in HUNT_UNDER:
        db.migration(a, name, ROOT)

    # Simulate a formerly public bucket with an overly broad SELECT policy and a real object.
    # The restrictive policy must still block both direct reader roles after replay.
    a.q("""
      insert into storage.buckets(id,public) values ('recordings-media',true) on conflict(id) do update set public=true;
      alter table storage.objects enable row level security;
      grant usage on schema storage to anon,authenticated;
      grant select on storage.objects to anon,authenticated;
      create policy fixture_permissive on storage.objects for select to anon, authenticated using (true);
      insert into storage.objects(bucket_id,name) values ('recordings-media','demo.mp3');
      create table recordings(id uuid primary key, space_id uuid, loom_asset_id uuid, price jsonb, required_entitlement text);
      create table library_assets(id uuid primary key, space_id uuid, status text, storage_bucket text, storage_path text);
      alter table space_memberships add column tier_id uuid, add column payment_status text;
      create table commerce_products(id uuid primary key, owner_kind text, owner_space_id uuid, product_kind text);
      create table commerce_order_items(order_id uuid, product_id uuid, qty int, subtotal_cents int);
      alter table commerce_orders add column buyer_profile_id uuid, add column owner_kind text, add column owner_space_id uuid,
        add column refunded_at timestamptz, add column amount_cents int, add column created_at timestamptz;
    """)
    count = len(EXPECTED)
    print(f'1. {len(PROPOSALS)} proposals, in file order, on one database')
    check(f'the proposals on disk are exactly the {count} this script knows', [p.name[:14] for p in PROPOSALS], list(EXPECTED))
    for path in PROPOSALS:
        a.q(path.read_text())
        print('   applied', path.name)
    once = shape(a)
    for path in PROPOSALS:
        a.q(path.read_text())
    twice = shape(a)
    changed = sorted(set(once) ^ set(twice))
    check(f'a second pass over all {count} changes no function, trigger, policy, column, constraint, index or grant', changed[:6], [])

    print('2. No two proposals define the same thing, except what REDEFINED names')
    owners = {}
    for path in PROPOSALS:
        for thing in defined_by(path):
            owners.setdefault(thing, []).append(path.name[:14])
    twice_made = {k: v for k, v in owners.items() if len(v) > 1}
    check('the only things two proposals define are the deliberate redefinitions', twice_made, REDEFINED)
    control = dict(owners)
    control[('function', 'replace_member_card')] = ['20270402060000', '20270402060100']   # an accident, invented here
    check('control: an accidental second definition would be caught', {k: v for k, v in control.items() if len(v) > 1} == REDEFINED, False)
    by_stamp = {p.name[:14]: p for p in PROPOSALS}
    for (kind, name), stamps in REDEFINED.items():
        if not all(stamp in by_stamp for stamp in stamps):
            check(f'{name}: every proposal that defines it is on disk', stamps, [stamp for stamp in stamps if stamp in by_stamp])
            continue
        header_lines = [line for line in by_stamp[stamps[-1]].read_text().splitlines() if line.startswith('--')]
        said = ' '.join(header_lines)
        check(f'{name}: the later proposal says in its own header that it replaces it and names the earlier file',
              (name in said, stamps[0] in said), (True, True))
        last = re.search(r'create or replace function\s+(?:public\.)?' + re.escape(name) + r'\s*\(.*?as (\$\w*\$)(.*?)\1', by_stamp[stamps[-1]].read_text(), re.I | re.S).group(2)
        check(f'{name}: after both passes the body in force is the later proposal\'s',
              a.q(f"select prosrc from pg_proc where proname = '{name.split('.')[-1]}' and pronamespace = '{name.split('.')[0] if '.' in name else 'public'}'::regnamespace"), last)

    print(f'3. The doors still work with all {count} in force')
    a.q("""grant usage on schema public, private, extensions, auth to anon, authenticated, service_role;
           grant all on all tables in schema public to service_role;
           grant select, insert, update, delete on public.event_rsvps to authenticated;
           grant select on public.events, public.profiles, public.circles, public.memberships to authenticated""")
    uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
    HOST, MEMBER, OUT, REMOVED = (uid(n) for n in (1, 2, 3, 4))
    SPACE, CIRCLE, OPEN, PRIVATE = (uid(n) for n in (10, 11, 12, 13))
    for i, p in enumerate((HOST, MEMBER, OUT, REMOVED), 1):
        a.q(f"insert into auth.users (id, email) values ('{uid(100 + i)}', 'local.member.{i}@example.test')")
        a.q(f"""insert into public.profiles (id, auth_user_id, display_name, handle, community_role)
                values ('{p}', '{uid(100 + i)}', 'Local Member {i}', 'local-member-{i}', 'crew')""")
    a.q(f"insert into public.spaces (id, slug, name, owner_profile_id) values ('{SPACE}', 'sample-studio', 'Sample Studio', '{HOST}')")
    a.q(f"insert into public.circles (id, slug, name, host_id, space_id) values ('{CIRCLE}', 'sample-circle', 'Sample Circle', '{HOST}', '{SPACE}')")
    for p in (MEMBER, REMOVED):
        a.q(f"insert into public.memberships (profile_id, circle_id) values ('{p}', '{CIRCLE}')")
    a.q(f"""insert into public.events (id, title, slug, host_id, scope_id, scope_type, starts_at, space_id, capacity, visibility) values
      ('{OPEN}', 'Sample Evening', 'sample-evening', '{HOST}', '{SPACE}', 'public', now() + interval '2 days', '{SPACE}', 1, 'public'),
      ('{PRIVATE}', 'Circle Evening', 'circle-evening', '{HOST}', '{CIRCLE}', 'circle', now() + interval '2 days', null, 5, 'circle_only')""")

    def as_member(client, who, sql):
        auth = a.q(f"select auth_user_id from public.profiles where id = '{who}'")
        client.q('begin')
        try:
            client.q(f"select set_config('request.jwt.claim.sub', '{auth}', true), set_config('request.jwt.claim.role', 'authenticated', true)")
            client.q('set local role authenticated')
            got = client.q(sql)
            client.q('commit')
            return got
        except AssertionError as error:
            client.q('rollback')
            return str(error)[:5]

    door = lambda ev, seat: f"select concat_ws(' ', r->>'outcome', r->>'reason') from public.door_admit_seat('{ev}', 'rsvp', '{seat}', '{HOST}') r"
    rsvp = lambda ev, who: f"insert into public.event_rsvps (event_id, profile_id, status) values ('{ev}', '{who}', 'going') returning status"
    held = lambda ev, who: a.q(f"select status from public.event_rsvps where event_id = '{ev}' and profile_id = '{who}'")
    # Events on Circles: the Circle wall decides who may answer; the seat rules decide what they get.
    check('Events + Circles: a Circle member answers the Circle event', as_member(b, MEMBER, rsvp(PRIVATE, MEMBER)), 'going')
    check('Events + Circles: a second member answers it too', as_member(b, REMOVED, rsvp(PRIVATE, REMOVED)), 'going')
    check('Events + Circles: an outsider is refused on the Circle event', as_member(b, OUT, rsvp(PRIVATE, OUT)), '42501')

    # Circles, then Events and Check-in: a removal gives the seat back, and that seat no longer opens the door.
    gone = a.q(f"select id from public.event_rsvps where event_id = '{PRIVATE}' and profile_id = '{REMOVED}'")
    removal = f"select public.remove_circle_member('{CIRCLE}', '{REMOVED}', '{HOST}')->>'outcome'"
    check('Circles: two hosts remove the same member at once, and it happens once', sorted(together(a, b, removal, removal)), ['already_removed', 'removed'])
    check('Circles + Events: the removed member no longer holds a seat', held(PRIVATE, REMOVED), 'not_going')
    check('Circles + Check-in: the seat they gave up does not open the door', a.q(door(PRIVATE, gone)), 'refused not_valid')
    check('Circles: a door that adds them again is refused', a.q(f"insert into public.memberships (profile_id, circle_id) values ('{REMOVED}', '{CIRCLE}')", expect='P0001'), 'P0001')
    check('Circles + Events: the removed member cannot answer the Circle event again',
          as_member(b, REMOVED, f"update public.event_rsvps set status = 'going' where id = '{gone}' returning status"), '42501')
    check('Circles + Events: the member who stayed keeps the seat', held(PRIVATE, MEMBER), 'going')

    check('Events: anyone signed in answers the public event', as_member(b, OUT, rsvp(OPEN, OUT)), 'going')
    check('Events: the last place is taken, so the next member waits', as_member(b, MEMBER, rsvp(OPEN, MEMBER)), 'waitlist')
    check('Events: the waiting member has a place in the line', a.q(f"select waitlisted_at is not null from public.event_rsvps where event_id = '{OPEN}' and profile_id = '{MEMBER}'"), 't')

    # Check-in on Events: one admission from two doors, and the log is written once. In the product the
    # door function is owned by postgres, which the member write guard on event_rsvps (20270345011900)
    # exempts. The fixture owner is not on that list, so here the function is owned by service_role,
    # the other exempt writer, as events_fixture.py does for record_ticket_seat. Without this a
    # MEMBER's seat is refused at the door in a fixture, which no single-app script had noticed:
    # the door script loads no guard, and the first-visit journey admits guests, whom the guard skips.
    a.q("""alter function public.door_admit_seat(uuid, text, uuid, uuid, timestamptz) owner to service_role;
           grant usage on schema private to service_role;
           grant execute on all functions in schema private to service_role;
           do $$ declare t record; begin
             for t in select tablename from pg_tables where schemaname = 'public' and rowsecurity loop
               execute format('create policy fixture_service_role on public.%I to service_role using (true) with check (true)', t.tablename);
             end loop; end $$""")
    seat = a.q(f"select id from public.event_rsvps where event_id = '{OPEN}' and profile_id = '{OUT}'")
    check('Check-in + Events: two doors, one admission', sorted(together(a, b, door(OPEN, seat), door(OPEN, seat))), ['admitted', 'duplicate'])
    log = lambda: a.rows(f"select seat_kind, seat_id, type from public.event_admission_log where event_id = '{OPEN}' order by id")
    check('Check-in: one row in the admission log', log(), [('rsvp', seat, 'admitted')])
    waiting = a.q(f"select id from public.event_rsvps where event_id = '{OPEN}' and profile_id = '{MEMBER}'")
    check('Check-in + Events: a waiting member is not admitted', a.q(door(OPEN, waiting)), 'refused waitlist')
    a.q(f"begin; set local role service_role; update public.event_rsvps set attended_at = null, attended_by = null where id = '{seat}'; commit")
    check('Check-in: taking it back adds a reversal and keeps the admission', [r[2] for r in log()], ['admitted', 'admission_reversed'])

    # Spotlight and QR Studio share the spaces row with everything above.
    check('Spotlight: a publish merges into the Space row', a.q(f"""select (public.merge_space_spotlight('{SPACE}', '{{"published": true}}')) is not null"""), 't')
    check('QR Studio: the capped creator is installed once', a.q("select count(*) from pg_proc where proname = 'qr_codes_create_within_cap'"), '1')

    print('4. Milestone 2: Membership Card and Airwaves beside the first six')
    h = lambda ch: ch * 64   # a 64-character stand-in for a sha256 hex
    card = lambda token: a.q(f"""insert into public.member_cards (profile_id, card_number, token_hash, uid_hash)
        values ('{MEMBER}', public.next_member_card_number(), '{h(token)}', '{h(token.upper())}') returning id""")
    lost, fresh, third = card('a'), card('b'), card('c')
    slot = a.q(f"select slot_id from public.member_cards where id = '{lost}'")
    swap = f"select public.replace_member_card('{lost}', '{fresh}')"
    check('Membership Card: two staff replace the same lost card with the same new one, and both are told ok', together(a, b, swap, swap), ('ok', 'ok'))
    check('Membership Card: the lost card is off and the new one holds its slot',
          a.rows(f"select id = '{fresh}', active, slot_id = '{slot}' from public.member_cards where id in ('{lost}', '{fresh}') order by active"),
          [('f', 'f', 't'), ('t', 't', 't')])
    check('Membership Card: a different replacement for the same lost card is refused', a.q(f"select public.replace_member_card('{lost}', '{third}')"), 'already_replaced')
    check('Membership Card: the replaced card cannot be switched back on', a.q(f"update public.member_cards set active = true where id = '{lost}'", expect='23514'), '23514')
    check('Membership Card + QR Studio: the capped creator still answers beside the card tables', a.q("select count(*) from pg_proc where proname in ('qr_codes_create_within_cap', 'replace_member_card')"), '2')

    episode = uid(50)
    save = f"select public.airwaves_save_episode('{MEMBER}', '{episode}', 'Morning Drift', 'River')"
    check('Airwaves: two devices save the same episode at once, and both are told it is saved', together(a, b, save, save), ('t', 't'))
    check('Airwaves: one row for one episode', a.q(f"select count(*) from public.airwaves_saved_episodes where profile_id = '{MEMBER}'"), '1')
    check('Airwaves: a signed-in member cannot read the saved table directly', as_member(b, MEMBER, 'select count(*) from public.airwaves_saved_episodes'), '42501')
    check('Milestone 2: anon and signed-in members cannot call either new function',
          a.rows("""select r, has_function_privilege(r, 'public.replace_member_card(uuid, uuid)', 'execute'),
                           has_function_privilege(r, 'public.airwaves_save_episode(uuid, uuid, text, text)', 'execute')
                    from unnest(array['anon', 'authenticated', 'service_role']) r order by 1"""),
          [('anon', 'f', 'f'), ('authenticated', 'f', 'f'), ('service_role', 't', 't')])

    print('5. Milestone 3: Programs and Device Studio beside the first eight')
    # Programs: the cap counted on the member's own day. One practice a day, sent from two devices at once.
    day, zone = a.rows("select (now() at time zone 'Pacific/Auckland')::date::text, 'Pacific/Auckland'")[0]
    zap = lambda who, d=day, z=zone: f"select (public.award_zaps_atomic_on_day('{who}', 'practice_logged', 12, 1, '{{}}'::jsonb, '{d}', '{z}'))->>'awarded'"
    check('Programs: two devices log one practice at once, and it is paid once', sorted(together(a, b, zap(MEMBER), zap(MEMBER))), ['false', 'true'])
    check('Programs: one payout row', a.q(f"select count(*) from public.zap_transactions where profile_id = '{MEMBER}' and action_type = 'practice_logged'"), '1')
    check('Programs: a time zone that does not exist is refused, never read as UTC', a.q(zap(OUT, day, 'Nowhere/Invented'), expect='22023'), '22023')
    # The old function and the new one take the same lock, so a mixed pair still pays once. The old one
    # counts the UTC day, so this holds only while the member's day and the UTC day both contain now.
    utc_day = a.q("select (now() at time zone 'UTC')::date::text")
    old = f"select (public.award_zaps_atomic('{HOST}', 'practice_logged', 12, 1, '{{}}'::jsonb))->>'awarded'"
    check('Programs: the old function and the new one, sent together for one member, pay once',
          sorted(together(a, b, old, zap(HOST, utc_day, 'UTC'))), ['false', 'true'])
    check('Programs: anon and signed-in members cannot call it',
          a.rows("""select r, has_function_privilege(r, 'public.award_zaps_atomic_on_day(uuid, text, integer, integer, jsonb, text, text)', 'execute')
                    from unnest(array['anon', 'authenticated', 'service_role']) r order by 1"""),
          [('anon', 'f'), ('authenticated', 'f'), ('service_role', 't')])

    # Device Studio on the tables Membership Card changed: the cap on a new card, with replacement in force.
    cap = int(re.search(r'cardsPerMember:\s*(\d+)', (ROOT / 'lib/devices/store.ts').read_text()).group(1))
    live = lambda: a.q(f"select count(*) from public.member_cards where profile_id = '{MEMBER}' and active and space_id is null")
    check('Device Studio: section 4 left this member two live cards', live(), '2')
    for n in range(cap - 3):
        card(f'{n}')
    mint = lambda t: f"insert into public.member_cards (profile_id, card_number, token_hash, uid_hash) values ('{MEMBER}', public.next_member_card_number(), '{h(t)}', '{h(t.upper())}') returning 'written'"
    got = together(a, b, mint('d'), mint('e'))
    check('Device Studio: two consoles write the last card at once, and one is refused by the cap', sorted(got), ['23514', 'written'])
    check('Device Studio: the member holds exactly the cap', live(), str(cap))
    check('Device Studio: a third try is refused with the reason the app reads', a.q(mint('f'), expect='23514'), '23514')
    # Device Studio + Membership Card: a replacement at the cap. The lost card goes off, the new one is
    # written into the place that freed, and replace_member_card is not refused.
    a.q(f"update public.member_cards set active = false, revoked_at = now() where id = '{third}'")
    spare = a.q(f"""insert into public.member_cards (profile_id, card_number, token_hash, uid_hash)
        values ('{MEMBER}', public.next_member_card_number(), '{h('f')}', '{h('F')}') returning id""")
    check('Device Studio + Membership Card: a replacement at the cap goes through', a.q(f"select public.replace_member_card('{third}', '{spare}')"), 'ok')
    check('Device Studio + Membership Card: the member still holds exactly the cap', live(), str(cap))
    check('Device Studio + Membership Card: the replaced card cannot come back on past the cap', a.q(f"update public.member_cards set active = true where id = '{third}'", expect='23514'), '23514')
    check('Device Studio: a card switched off is not counted, so a member at the cap can be written one that is off',
          a.q(f"insert into public.member_cards (profile_id, token_hash, active) values ('{MEMBER}', '{h('g')}', false) returning active"), 'f')
    scanners = int(re.search(r'devicesPerSpace:\s*(\d+)', (ROOT / 'lib/devices/store.ts').read_text()).group(1))
    reg = lambda n: f"insert into public.scanner_devices (space_id, label, secret_hash) values ('{SPACE}', 'Counter', '{h(n)}') returning 'registered'"
    for n in range(scanners - 1):
        a.q(reg(f'{n}'))
    check('Device Studio: two registrations for the last scanner place at once, and one is refused', sorted(together(a, b, reg('a'), reg('b'))), ['23514', 'registered'])
    check('Device Studio: the Space holds exactly the scanner cap', a.q(f"select count(*) from public.scanner_devices where space_id = '{SPACE}' and active"), str(scanners))
    check('Milestone 3: no role but the owner can call either trigger function directly',
          a.rows("""select r, has_function_privilege(r, 'public.member_cards_hold_cap()', 'execute'), has_function_privilege(r, 'public.scanner_devices_hold_cap()', 'execute')
                    from unnest(array['anon', 'authenticated']) r order by 1"""),
          [('anon', 'f', 'f'), ('authenticated', 'f', 'f')])

    print('6. Round 4: eight more, beside the first ten')
    grants = lambda sig: a.rows(f"""select r, has_function_privilege(r, '{sig}', 'execute')
                                     from unnest(array['anon', 'authenticated', 'service_role']) r order by 1""")
    SERVICE_ONLY = [('anon', 'f'), ('authenticated', 'f'), ('service_role', 't')]

    # Circles 040100 on Circles 040000 and the Events people: a members-only post of a CLOSED Circle is read
    # by its members and by no one else, by every read, and a removal (040000) ends the read at once.
    CLOSED, POST = uid(14), uid(60)
    a.q(f"""insert into public.circles (id, slug, name, host_id, space_id, access) values ('{CLOSED}', 'closed-circle', 'Closed Circle', '{HOST}', '{SPACE}', 'invite');
            insert into public.memberships (profile_id, circle_id) values ('{HOST}', '{CLOSED}'), ('{MEMBER}', '{CLOSED}'), ('{REMOVED}', '{CLOSED}');
            insert into public.platform_flags values ('feed_open', true);
            insert into public.posts (id, author_id, body, scope_id, visibility) values ('{POST}', '{MEMBER}', 'members only', '{CLOSED}', 'group');
            insert into public.post_reactions (post_id, profile_id, reaction_type) values ('{POST}', '{HOST}', 'heart');
            insert into public.post_mentions (post_id, profile_id) values ('{POST}', '{HOST}');
            grant select on public.posts, public.post_reactions, public.post_mentions, public.platform_flags to anon, authenticated""")
    in_feed = "select count(*) from public.feed_for_viewer('recent', 100) where body = 'members only'"
    on_page = f"select count(*) from public.scoped_feed_for_viewer(array['{CLOSED}']::uuid[], 'recent', 100) where body = 'members only'"
    direct = f"""select concat_ws(' ', (select count(*) from public.posts where id = '{POST}'), (select count(*) from public.post_reactions where post_id = '{POST}'),
                                 (select count(*) from public.post_mentions where post_id = '{POST}'))"""
    reads = lambda who: (as_member(b, who, in_feed), as_member(b, who, on_page), as_member(b, who, direct))
    check('Circles: a member reads the members-only post in the main feed, on the Circle page and directly, with its reactions and mentions', reads(MEMBER), ('1', '1', '1 1 1'))
    check('Circles: the Host, who holds a membership row as in circles_removal.py, reads it too', reads(HOST), ('1', '1', '1 1 1'))
    check('Circles: before the removal, the second member reads it', reads(REMOVED), ('1', '1', '1 1 1'))
    check('Circles: someone outside the Circle reads none of it, with the open feed switch on', reads(OUT), ('0', '0', '0 0 0'))
    check('Circles: the Host removes the second member from the closed Circle', a.q(f"select public.remove_circle_member('{CLOSED}', '{REMOVED}', '{HOST}')->>'outcome'"), 'removed')
    check('Circles (both proposals): the removed member reads none of it from then on', reads(REMOVED), ('0', '0', '0 0 0'))
    check('Circles: the member who stayed still reads it', reads(MEMBER), ('1', '1', '1 1 1'))
    b.q('begin; set local role anon')
    check('Circles: signed out, no post, reaction or mention of it', b.q(direct), '0 0 0')
    check('Circles: signed out, the feed reader stays closed', b.q(in_feed, expect='42501'), '42501')
    b.q('rollback')

    # Spotlight 050100 on the Space row everything above shares: no save while the Space is not active.
    save_sql = f"""select (public.merge_active_space_spotlight('{SPACE}', '{{"published": true}}')) is not null"""
    save = lambda: a.q(save_sql)
    prefs = lambda: a.q(f"select md5(preferences::text) from public.spaces where id = '{SPACE}'")
    check('Spotlight: an active Space takes a save', save(), 't')
    kept = prefs()
    a.q(f"update public.spaces set status = 'suspended' where id = '{SPACE}'")
    check('Spotlight: a suspended Space takes no save, and its page is left as it was', (save(), prefs()), ('f', kept))
    check('Spotlight + Circles: the suspended Space\'s closed Circle still keeps its members-only post inside', (reads(MEMBER), reads(OUT)), (('1', '1', '1 1 1'), ('0', '0', '0 0 0')))
    a.q(f"update public.spaces set status = 'active' where id = '{SPACE}'")
    check('Spotlight: two editors save at once after the Space is active again, and both are taken', together(a, b, save_sql, save_sql), ('t', 't'))
    check('Spotlight: only the service role can call it', grants('public.merge_active_space_spotlight(uuid, jsonb)'), SERVICE_ONLY)

    # Device Studio 130100 on the cards sections 4 and 5 left: MEMBER holds exactly the cap, Frequency-wide.
    on = lambda t: f"update public.member_cards set active = true where token_hash = '{h(t)}' returning 'switched'"
    check('Device Studio: at the cap, a card that is off cannot be switched on', a.q(on('g'), expect='23514'), '23514')
    a.q(f"insert into public.member_cards (profile_id, token_hash, active) values ('{MEMBER}', '{h('i')}', false)")
    a.q(f"update public.member_cards set active = false, revoked_at = now() where token_hash = '{h('d')}' or token_hash = '{h('e')}'")
    check('Device Studio: one place is free again', live(), str(cap - 1))
    check('Device Studio: two phones switch two cards on for the one place at once, and one is refused', sorted(together(a, b, on('g'), on('i'))), ['23514', 'switched'])
    check('Device Studio: the member holds exactly the cap, never one more', live(), str(cap))

    # Membership Card 060100 with Device Studio 130100: a card Sample Studio issued, switched off by its holder.
    issue = lambda t, active='true': a.q(f"""insert into public.member_cards (profile_id, space_id, token_hash, uid_hash, active)
        values ('{OUT}', '{SPACE}', '{h(t)}', '{h(t.upper())}', {active}) returning id""")
    studio = issue('j')
    pause = lambda card: a.q(f"update public.member_cards set active = false, revoked_at = now(), paused_by_holder_at = now() where id = '{card}'")
    back_on = lambda card, space=SPACE: f"select public.space_switch_member_card_on('{card}', '{space}', '{HOST}')"
    pause(studio)
    check('Membership Card: another Space cannot switch the card on', a.q(back_on(studio, uid(99))), 'not_found')
    check('Membership Card: two staff of the Space switch it back on at once, and both are told ok', together(a, b, back_on(studio), back_on(studio)), ('ok', 'ok'))
    check('Membership Card: the card is on, and the staffer is recorded',
          a.rows(f"select active, revoked_at is null, paused_by_holder_at is null, switched_on_by = '{HOST}' from public.member_cards where id = '{studio}'"), [('t', 't', 't', 't')])
    a.q(f"update public.member_cards set active = false, revoked_at = now() where id = '{studio}'")   # staff, not the holder
    check('Membership Card: a card the Space\'s staff switched off is not the holder\'s to have switched back', a.q(back_on(studio)), 'revoked')
    paused = issue('k')
    pause(paused)
    for letter in 'lmnopqrstuvwxyz'[:cap]:
        issue(letter)
    check('Membership Card + Device Studio: at the Space\'s cap, switching back on is refused with a reason', a.q(back_on(paused)), 'cap')
    check('Membership Card + Device Studio: and the same card switched on by a plain write is refused by the cap trigger',
          a.q(f"update public.member_cards set active = true, revoked_at = null where id = '{paused}'", expect='23514'), '23514')
    check('Membership Card + Device Studio: the Space\'s cap does not count against the member\'s Frequency-wide cards', live(), str(cap))
    check('Membership Card: only the service role can call it', grants('public.space_switch_member_card_on(uuid, uuid, uuid)'), SERVICE_ONLY)

    # Programs 110100 beside 110000: each purse is paid once from two devices, on the ledgers 110000 writes.
    HOUSE, CHALLENGE, SEASON = uid(70), uid(71), 3
    a.q(f"""insert into public.journey_plans values ('{HOUSE}', 'House Journey');
            insert into public.season_challenges (id, season, slug, name, description, category, journey_id)
              values ('{CHALLENGE}', {SEASON}, 'express', 'Expression', 'Share it', 'seasonal', '{HOUSE}');
            insert into public.journey_completions (profile_id, journey_id, season) values ('{MEMBER}', '{HOUSE}', {SEASON});
            insert into public.store_items (slug, name, description, category, gem_cost, is_active) values ('journey-badge-mind', 'Mind badge', 'Trophy', 'cosmetic', 0, false)""")
    express = f"select public.settle_expression_purse('{MEMBER}', '{CHALLENGE}', '{HOUSE}', {SEASON}, 'online', null, 50, 30)->>'gems'"
    check('Programs: two devices finish the Expression Challenge at once, and its purse is paid once', sorted(together(a, b, express, express)), ['0', '30'])
    check('Programs: one row in the Gem ledger', a.q(f"select count(*) from public.gem_transactions where profile_id = '{MEMBER}' and action_type = 'expression_challenge'"), '1')
    purse = f"select public.settle_journey_finish_purse('{MEMBER}', '{HOUSE}', {SEASON}, 75, null, 75)->>'paid'"
    check('Programs: two devices settle the Journey finish purse at once, and it is paid once', sorted(together(a, b, purse, purse)), ['false', 'true'])
    check('Programs (both proposals): the finish purse and the day\'s one practice each have one row in the Zap ledger',
          a.rows(f"select action_type, count(*) from public.zap_transactions where profile_id = '{MEMBER}' group by 1 order by 1"), [('journey_finished', '1'), ('practice_logged', '1')])
    check('Programs: the member\'s practice for today is still refused after the purse', a.q(zap(MEMBER)), 'false')
    badge = f"select public.grant_store_item_once('{MEMBER}', 'journey-badge-mind')->>'granted'"
    check('Programs: two devices claim the Trophy at once, and it is granted once', sorted(together(a, b, badge, badge)), ['false', 'true'])
    check('Programs: only the service role can call the three',
          [grants(sig) for sig in ('public.settle_expression_purse(uuid, uuid, uuid, integer, text, uuid, integer, integer)',
                                   'public.settle_journey_finish_purse(uuid, uuid, integer, integer, integer, integer)',
                                   'public.grant_store_item_once(uuid, text)')], [SERVICE_ONLY] * 3)

    # Programs 110200 on the Circles above: a Program lists the closed Circle as a Chapter.
    PROGRAM = uid(80)
    a.q(f"insert into public.topical_channels values ('{PROGRAM}', 'Sample Program')")
    listing = lambda note: f"""insert into public.program_chapter_listings (channel_id, circle_id, position, note, updated_by) values ('{PROGRAM}', '{CLOSED}', 0, '{note}', '{HOST}')
        on conflict (channel_id, circle_id) do update set note = excluded.note, updated_at = now() returning 'saved'"""
    check('Programs + Circles: two managers list the same Chapter at once, and both saves are taken', together(a, b, listing('first'), listing('second')), ('saved', 'saved'))
    check('Programs + Circles: the Chapter is listed once', a.q(f"select count(*) from public.program_chapter_listings where circle_id = '{CLOSED}'"), '1')
    check('Programs: a signed-in member cannot read the Chapter list or the enrollment switch',
          (as_member(b, MEMBER, 'select count(*) from public.program_chapter_listings'), as_member(b, MEMBER, 'select count(*) from public.program_enrollment')), ('42501', '42501'))
    a.q(f"insert into public.program_enrollment (channel_id, is_open, updated_by) values ('{PROGRAM}', false, '{HOST}')")
    check('Programs: closing enrollment leaves the listed Chapter listed', a.q(f"select published from public.program_chapter_listings where circle_id = '{CLOSED}'"), 't')
    a.q(f"delete from public.topical_channels where id = '{PROGRAM}'")
    check('Programs: removing the Program removes its list and its switch, and nothing of the Circle',
          a.rows(f"""select (select count(*) from public.program_chapter_listings), (select count(*) from public.program_enrollment),
                            (select count(*) from public.circles where id = '{CLOSED}'), (select count(*) from public.posts where id = '{POST}')"""), [('0', '0', '1', '1')])

    # Hunts 120000 on the same people and Space: a two-stop Trail run by Sample Studio with one partner venue.
    SHOP, HUNT, VERSION, RUN = uid(15), uid(90), uid(91), uid(92)
    NODES, STOPS = (uid(93), uid(94)), (uid(95), uid(96))
    sha = lambda text: hashlib.sha256(text.encode()).hexdigest()
    a.q(f"""insert into public.spaces (id, slug, name, owner_profile_id) values ('{SHOP}', 'sample-print-shop', 'Sample Print Shop', '{OUT}');
      insert into public.hunts (id, slug, visibility, owner_space_id, status, created_by) values ('{HUNT}', 'sample-two-stop-route', 'private', '{SPACE}', 'draft', '{HOST}');
      insert into public.hunt_versions (id, hunt_id, version_no, status) values ('{VERSION}', '{HUNT}', 1, 'draft');
      insert into public.hunt_missions (version_id, hunt_id, mission_key, title) values ('{VERSION}', '{HUNT}', 'stop-1', 'Stop one'), ('{VERSION}', '{HUNT}', 'stop-2', 'Stop two');
      insert into public.hunt_nodes (id, hunt_id, custodian_space_id) values ('{NODES[0]}', '{HUNT}', '{SPACE}'), ('{NODES[1]}', '{HUNT}', '{SPACE}');
      insert into public.hunt_placements (id, hunt_id, hunt_node_id, slug, medium) values ('{STOPS[0]}', '{HUNT}', '{NODES[0]}', 'sample-01', 'qr'), ('{STOPS[1]}', '{HUNT}', '{NODES[1]}', 'sample-02', 'nfc');
      insert into public.hunt_partners (hunt_id, space_id, status, invited_by, invitee_profile_id, accepted_by, effective_at, terms_version, permitted_roles)
        values ('{HUNT}', '{SHOP}', 'accepted', '{HOST}', '{OUT}', '{OUT}', now() - interval '1 hour', 'sample-terms', '{{operator}}');
      insert into public.hunt_mission_placements (version_id, hunt_id, mission_key, placement_id, venue_space_id) values
        ('{VERSION}', '{HUNT}', 'stop-1', '{STOPS[0]}', '{SPACE}'), ('{VERSION}', '{HUNT}', 'stop-2', '{STOPS[1]}', '{SHOP}');
      update public.hunt_versions set status = 'published', content_hash = 'sample-hash', published_at = now() where id = '{VERSION}';
      update public.hunts set current_version_id = '{VERSION}', status = 'live', visibility = 'unlisted' where id = '{HUNT}';
      insert into public.hunt_runs (id, hunt_id, version_id, subject_profile_id) values ('{RUN}', '{HUNT}', '{VERSION}', '{MEMBER}')""")

    def stop(mission, placement, key, who=MEMBER, run=RUN):
        request = sha(json.dumps([who, run, mission, placement, f'node:{placement}', 'signed_node']))
        return json.loads(a.q(f"select public.hunt_claim_apply('{who}','{run}','{mission}','{placement}','node:{placement}','signed_node','{sha(key)}','{request}',null)::text"))['result']
    finish = lambda credited, closed='null', run=RUN: f"select public.hunt_run_finish('{run}', {credited}, {closed})::jsonb->>'result'"
    check('Hunts: the member confirms stop one at Sample Studio', stop('stop-1', STOPS[0], 'stop-one'), 'credited')
    check('Hunts: a finish that counted the partner venue out while it is still a partner is refused', a.q(finish(1, f"'{{{STOPS[1]}}}'::uuid[]")), 'stale_closures')
    check('Hunts: the member confirms stop two at the partner venue', stop('stop-2', STOPS[1], 'stop-two'), 'credited')
    check('Hunts: a finish that read one credit while the run holds two is refused', a.q(finish(1)), 'stale_progress')
    check('Hunts: two devices finish the run at once, and it is finished once', sorted(together(a, b, finish(2), finish(2))), ['already', 'finished'])
    check('Hunts: the run is completed, with one audit row',
          a.rows(f"select state, (select count(*) from public.hunt_audit where run_id = '{RUN}' and action = 'run_completed') from public.hunt_runs where id = '{RUN}'"), [('completed', '1')])
    a.q(f"update public.spaces set status = 'suspended' where id = '{SPACE}'")
    check('Hunts + Spotlight: with the organising Space suspended, the finished run stays finished and the Space takes no Spotlight save', (a.q(finish(2)), save()), ('already', 'f'))
    a.q(f"update public.spaces set status = 'active' where id = '{SPACE}'")
    # Hunts 120100 on 120000: the partner venue's Space is suspended, so its stop closes for a second player.
    RUN2 = uid(97)
    a.q(f"insert into public.hunt_runs (id, hunt_id, version_id, subject_profile_id) values ('{RUN2}', '{HUNT}', '{VERSION}', '{REMOVED}')")
    check('Hunts: a second player confirms stop one', stop('stop-1', STOPS[0], 'second-stop-one', REMOVED, RUN2), 'credited')
    a.q(f"update public.spaces set status = 'suspended' where id = '{SHOP}'")
    check('Hunts: the printed code of a suspended venue Space credits nothing',
          (stop('stop-2', STOPS[1], 'second-stop-two', REMOVED, RUN2), a.q(f"select count(*) from public.hunt_progress where run_id = '{RUN2}' and disposition = 'credited'")), ('venue_not_active', '1'))
    check('Hunts (both proposals): a finish that did not count the suspended venue out is refused', a.q(finish(1, "'{}'::uuid[]", RUN2)), 'stale_closures')
    check('Hunts (both proposals): two devices finish on the stop that is left at once, and it is finished once',
          sorted(together(a, b, finish(1, f"'{{{STOPS[1]}}}'::uuid[]", RUN2), finish(1, f"'{{{STOPS[1]}}}'::uuid[]", RUN2))), ['already', 'finished'])
    a.q(f"update public.spaces set status = 'active' where id = '{SHOP}'")
    check('Hunts: the venue Space made active again does not undo either finish',
          a.rows(f"select state from public.hunt_runs where id in ('{RUN}', '{RUN2}')"), [('completed',), ('completed',)])
    check('Hunts: only the service role can call it', grants('public.hunt_run_finish(uuid, integer, uuid[])'), SERVICE_ONLY)

    check('Airwaves bucket has private reads',a.q("select public from storage.buckets where id='recordings-media'"),'f')
    for role in ('anon','authenticated'):
        check(role+' cannot call protected grants',a.q(f"""select bool_or(has_function_privilege('{role}',f,'execute'))
            from unnest(array['public.airwaves_listener_grant(uuid,uuid,uuid)','public.claim_guest_receipt(uuid)',
             'public.hunt_run_finish(uuid,integer,uuid[])','public.merge_active_space_spotlight(uuid,jsonb)']) as t(f)"""),'f')
        b.q('set role '+role)
        check(role+' storage reads blocked despite broad grant',b.q("select count(*) from storage.objects where bucket_id='recordings-media'"),'0')
        b.q('reset role')
    recording, asset, product, sale, tier = (uid(n) for n in range(1201,1206))
    a.q(f"""
      insert into recordings values ('{recording}','{SPACE}','{asset}','{{"mode":"fixed","amountCents":500}}',null);
      insert into library_assets values ('{asset}','{SPACE}','approved','recordings-media','demo.mp3');
      insert into commerce_products values ('{product}','space','{SPACE}','digital');
      insert into commerce_orders(id,status,buyer_profile_id,owner_kind,owner_space_id,refunded_at,amount_cents,created_at)
        values ('{sale}','paid','{MEMBER}','space','{SPACE}',null,500,now());
      insert into commerce_order_items values ('{sale}','{product}',1,500);
      insert into airwaves_access_rules(recording_id,product_id,valid_from)
        values ('{recording}','{product}',now()-interval '10 seconds');
    """)
    b.q('set role service_role')
    def allowed(who=MEMBER,space=SPACE):
        return b.q(f"select airwaves_listener_grant('{recording}','{space}','{who}')->>'allowed'")
    check('The paying member can listen',allowed(),'true')
    check('Other profile blocked',allowed(OUT),None)
    check('Wrong Space blocked',allowed(MEMBER,uid(412)),None)
    a.q(f"update commerce_orders set refunded_at=now() where id='{sale}'")
    check('Refund closes access',allowed(),None)
    a.q(f"""update commerce_orders set refunded_at=null where id='{sale}';
      insert into space_membership_tiers(id,space_id) values ('{tier}','{SPACE}');
      update recordings set required_entitlement='supporters' where id='{recording}';
      update airwaves_access_rules set tier_id='{tier}',entitlement_key='supporters' where recording_id='{recording}';""")
    check('Paid alone no longer qualifies when a tier is also required', allowed(),None)
    a.q(f"insert into space_memberships(space_id,member_profile_id,tier_id,status,payment_status) values ('{SPACE}','{MEMBER}','{tier}','active','active')")
    check('Matching active tier and order qualify',allowed(),'true')
    a.q(f"update space_memberships set payment_status='expired' where tier_id='{tier}'")
    check('Expired tier revokes access',allowed(),None)
    b.q('reset role')
    print('7. Round 5: the ten later proposals beside the rest')
    # Events: one place left on an allowance of the host's present count plus one, asked for by two clients.
    have = int(a.q(f"select count(*) from public.events where host_id = '{HOST}'"))
    event = lambda n: json.dumps([{'title': f'Sample Night {n}', 'slug': f'sample-night-{n}', 'host_id': HOST, 'scope_id': SPACE, 'scope_type': 'public', 'starts_at': '2030-01-01T18:00:00Z', 'space_id': SPACE, 'visibility': 'public'}])
    make = lambda n: f"select coalesce((public.events_create_within_allowance('{HOST}', null, {have + 1}, 'request-{n}', '{event(n)}'::jsonb))->>'status', '')"
    answers = together(a, b, make(1), make(2))
    check('Events: two clients ask for the last place, and one event is added', (a.q(f"select count(*) from public.events where host_id = '{HOST}'"), len(set(answers))), (str(have + 1), 2))
    # Events: the guest limit travels with one member's own answer and leaves nothing behind for the next write.
    GIG = uid(120)
    a.q(f"""insert into public.events (id, title, slug, host_id, scope_id, scope_type, starts_at, space_id, capacity, visibility)
           values ('{GIG}', 'Sample Gig', 'sample-gig', '{HOST}', '{SPACE}', 'public', now() + interval '3 days', '{SPACE}', 50, 'public')""")
    answer = f"select public.event_rsvp_within_guest_allowance('{GIG}', 1, false)->>'status'"
    check('Events: at a guest allowance of one the second member waits', (as_member(b, MEMBER, answer), as_member(b, OUT, answer)), ('going', 'waitlist'))
    check('Events: a plain answer in the same session is not held to that limit', as_member(b, HOST, rsvp(GIG, HOST)), 'going')

    # Circles: whoever runs a Circle reads and posts in it with no membership row; a create and a transfer share one count.
    # The Circle is closed here: the fixture's own read policy is `using (true)`, so only the wall answers.
    a.q(f"grant select, insert on public.posts to authenticated; update public.circles set access = 'invite' where id = '{CIRCLE}'")
    check('Circles: the Host holds no membership row', a.q(f"select count(*) from public.memberships where circle_id = '{CIRCLE}' and profile_id = '{HOST}'"), '0')
    note = lambda who, body: f"insert into public.posts (author_id, body, scope_id, visibility, post_type) values ('{who}', '{body}', '{CIRCLE}', 'group', 'feed')"
    said = lambda body: a.q(f"select count(*) from public.posts where body = '{body}'")
    as_member(b, HOST, note(HOST, 'round 5 from the host'))
    refused = as_member(b, OUT, note(OUT, 'round 5 from outside'))
    check('Circles: the Host posts members-only, an outsider is refused', (said('round 5 from the host'), refused, said('round 5 from outside')), ('1', '42501', '0'))
    sees = lambda who: as_member(b, who, "select count(*) from public.posts where body = 'round 5 from the host'")
    check('Circles: the Host and a member read it, an outsider and a removed member do not', [sees(w) for w in (HOST, MEMBER, OUT, REMOVED)], ['1', '1', '0', '0'])
    LOOSE = uid(121)
    a.q(f"insert into public.circles (id, slug, name, host_id) values ('{LOOSE}', 'loose-circle', 'Loose Circle', '{HOST}')")
    held_by = lambda: int(a.q(f"select count(*) from public.circles where space_id = '{SPACE}' and status::text in ('draft', 'forming', 'active')"))
    room = held_by() + 1
    move = f"select public.circle_attach_within_cap('{LOOSE}', '{SPACE}', null, {room})->>'status'"
    start = f"""select public.circle_draft_create_within_cap('{SPACE}', '{HOST}', {room}, '{{"name": "New Circle", "slug": "new-circle"}}'::jsonb, 'circle-request')->>'status'"""
    won = together(a, b, move, start)
    check('Circles: a transfer and a create race for the last place, and one is over the cap', ([x == 'over_cap' for x in won].count(True), held_by()), (1, room))

    # Spotlight (over one stub table, network_central_admins): the seat is read at the write, on the same Space row.
    seated = lambda who: a.q(f"""select coalesce(r->>'refused', case when r ? 'was_published' then 'saved' end) from public.merge_seated_space_spotlight('{who}', '{SPACE}', '{{"published": true}}'::jsonb) r""")
    check('Spotlight: the owner saves, someone with no seat is refused', (seated(HOST), seated(OUT)), ('saved', 'seat'))

    # Journeys: one publish place, two clients.
    PLANS = (uid(122), uid(123))
    a.q(f"insert into public.journey_plans (id, title, author_id) values ('{PLANS[0]}', 'One', '{OUT}'), ('{PLANS[1]}', 'Two', '{OUT}')")
    publish = lambda plan: f"select public.journey_publish_within_cap('{plan}', 'public', 1, null)->>'status'"
    check('Journeys: two drafts race for one place, and one is published', sorted(together(a, b, publish(PLANS[0]), publish(PLANS[1]))), ['over_cap', 'published'])
    seats = lambda who: f"select public.journey_seats_take_within_cap('{PLANS[0]}', array['{who}']::uuid[], 1, 'journey', null)->>'status'"
    check('Journeys: two people race for one seat, and one gets it', sorted(together(a, b, seats(MEMBER), seats(REMOVED))), ['people_full', 'seated'])

    # Programs: a second repair pays nothing more, even when two run at once.
    a.q(f"insert into public.reward_grants (profile_id, rule_key, reward_kind, amount, granted_at) values ('{OUT}', 'journey.finish.zaps:{OUT}:{PLANS[0]}:1', 'zaps', 100, now() - interval '1 hour')")
    paid = lambda: a.q(f"select count(*) from public.zap_transactions where profile_id = '{OUT}' and action_type = 'journey_finished'")
    repair = f"select public.repair_unpaid_quest_claims('{OUT}', 100, 500)::text"
    before = paid()
    together(a, b, repair, repair)
    check('Programs: an old unpaid claim is paid once by two repairs at once', (before, paid()), ('0', '1'))

    # Membership Card and Device Studio on one member_cards row.
    team = lambda who, n, minted='null': f"""insert into public.member_cards (profile_id, space_id, face_space_id, card_number, token_hash, console_minted_by)
        values ('{who}', '{SHOP}', '{SHOP}', public.next_member_card_number(), '{sha(n)}', {minted}) returning 'made'"""
    staff = f"'{HOST}'"
    check('Device Studio: two consoles of one staffer start the same card at once, and one is refused', sorted(together(a, b, team(OUT, 'console-1', staff), team(OUT, 'console-2', staff))), ['23505', 'made'])
    a.q(f"update public.member_cards set active = false, revoked_at = now(), paused_by_space_at = now() where console_minted_by = '{HOST}'")
    check('Membership Card: a Space pause keeps its mark', a.q(f"select paused_by_space_at is not null from public.member_cards where console_minted_by = '{HOST}'"), 't')
    check('Device Studio: a card switched off no longer holds up the next one', a.q(team(OUT, 'console-3', staff)), 'made')
    a.q(f"update public.member_cards set active = false, revoked_at = now() + interval '1 second' where console_minted_by = '{HOST}'")
    check('Membership Card: a later revoke clears the mark on both', a.q(f"select count(*) from public.member_cards where console_minted_by = '{HOST}' and paused_by_space_at is not null"), '0')

    ROUND5 = ['public.events_create_within_allowance(uuid, uuid, integer, text, jsonb)', 'public.circle_draft_create_within_cap(uuid, uuid, integer, jsonb, text)',
              'public.circle_publish_within_cap(uuid, uuid, integer)', 'public.circle_attach_within_cap(uuid, uuid, uuid, integer)',
              'public.merge_seated_space_spotlight(uuid, uuid, jsonb)', 'public.journey_publish_within_cap(uuid, text, integer, uuid)',
              'public.journey_seats_take_within_cap(uuid, uuid[], integer, text, uuid)', 'public.repair_unpaid_quest_claims(uuid, integer, integer)',
              'public.quest_reward_recovery_candidates(integer, integer)']
    for name in ROUND5:
        check(f'only the service role can call {name.split("(")[0]}', grants(name), SERVICE_ONLY)

print()
if failed:
    sys.exit(f'{len(failed)} check(s) failed: ' + '; '.join(failed))
print('All checks passed.')
