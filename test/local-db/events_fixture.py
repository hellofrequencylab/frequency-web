"""Shared stubs for the Events checks that run on a disposable local PostgreSQL.

Set PGFIX_DIR to the folder that holds pgfix.py. Only the tables the repo migrations touch are
stubbed here; every rule under test (capacity, guards, guest seats, reminder stamps) is loaded
from supabase/migrations. Synthetic people only.
"""
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
_dir = os.environ.get('PGFIX_DIR')
if not _dir or not Path(_dir, 'pgfix.py').exists():
    sys.exit('PGFIX_DIR must name the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, _dir)
import pgfix  # noqa: E402

STUBS = """
create schema if not exists private;
create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz default now());
create table public.profiles (id uuid primary key, auth_user_id uuid, display_name text);
create table public.gem_config (action_type text primary key, daily_cap int);
insert into public.gem_config values ('event_rsvp', null);
create table public.events (
  id uuid primary key default gen_random_uuid(), title text not null, slug text unique not null,
  scope_id uuid, scope_type text, host_id uuid, visibility text not null default 'public',
  status text not null default 'published', removed_at timestamptz, is_cancelled boolean not null default false,
  starts_at timestamptz not null, ends_at timestamptz, time_zone text default 'America/Los_Angeles',
  capacity int, join_mode text not null default 'rsvp', price_cents int, details jsonb);
create table public.event_cohosts (event_id uuid, profile_id uuid, status text);
create table public.event_ticket_types (id uuid primary key default gen_random_uuid(), event_id uuid,
  active boolean default true, pricing_mode text default 'free', member_only boolean default false,
  space_members_only boolean default false, space_tier_id uuid, quantity int, sold int default 0);
create table public.event_tickets (id uuid primary key default gen_random_uuid(),
  event_id uuid references public.events(id), ticket_type_id uuid, buyer_profile_id uuid, guest_email text,
  status text not null default 'pending', refunded_at timestamptz, stripe_payment_intent_id text,
  qty int default 1, entity_id uuid, platform_fee_cents int, amount_cents int, currency text);
create table public.event_rsvps (
  id uuid primary key default gen_random_uuid(), event_id uuid not null references public.events(id) on delete cascade,
  profile_id uuid not null references public.profiles(id),
  status text not null default 'going' check (status in ('going','not_going','maybe','waitlist')),
  approval_status text not null default 'none' check (approval_status in ('none','pending','approved')),
  plus_ones int not null default 0, plus_one_names text[] default '{}', decline_reason text,
  created_at timestamptz default now(), attended_at timestamptz, attended_by uuid,
  reminder_7d_sent_at timestamptz, reminder_24h_sent_at timestamptz, reminder_2h_sent_at timestamptz,
  constraint event_rsvps_event_id_profile_id_key unique (event_id, profile_id));
create table public.event_questions (id uuid primary key, event_id uuid, prompt text, type text, options jsonb,
  required boolean, position int, created_at timestamptz default now());
create table public.event_question_answers (id uuid primary key default gen_random_uuid(), question_id uuid,
  profile_id uuid, answer text, updated_at timestamptz);
create type public.community_role as enum ('visitor','member','crew','host','guide','mentor');
create function private.get_my_profile_id() returns uuid language sql stable security definer
  as $$ select id from public.profiles where auth_user_id = auth.uid() $$;
create function private.get_my_role() returns public.community_role language sql stable
  as $$ select 'member'::public.community_role $$;
alter table public.event_rsvps enable row level security;
create policy "read own" on public.event_rsvps for select using (profile_id = private.get_my_profile_id());
create policy "server" on public.event_rsvps for all to service_role using (true) with check (true);
grant usage on schema public, private, auth, extensions to anon, authenticated, service_role;
-- As on Supabase. Without it a script passes only when another fixture set it first.
alter role service_role bypassrls;
grant all on all tables in schema public to authenticated, service_role;
"""
CAPACITY_TRIGGER = """
create function public.enforce_event_rsvp_capacity() returns trigger language plpgsql as $$ begin return NEW; end $$;
create trigger trg_enforce_event_rsvp_capacity before insert or update on public.event_rsvps
  for each row execute function public.enforce_event_rsvp_capacity();
"""
# In date order, exactly as the repo holds them.
MIGRATIONS = [
    'guest_rsvp_seats', 'event_capacity_trigger_locks_the_event_row', 'event_ticket_reminder_stamps',
    'guest_seat_token', 'a_paid_ticket_is_a_seat_in_the_room', 'event_rsvps_member_write_guard',
    'event_rsvps_approval_gated_insert', 'guest_rsvp_database_side_cap', 'event_rsvps_ticket_seat_guard',
]


def build(db, extra=()):
    c = db.client()
    c.q('create extension if not exists pgcrypto with schema extensions')
    c.q(STUBS)
    c.q(CAPACITY_TRIGGER)
    for name in [*MIGRATIONS, *extra]:
        db.migration(c, name, ROOT)
    c.q('grant all on all tables in schema public to authenticated, service_role')
    # In the product this function is owned by postgres, which the member write guard exempts. The
    # owner here is 'fixture', so hand it to the other exempt role.
    c.q('grant create on schema public to service_role; '
        'alter function public.record_ticket_seat(uuid) owner to service_role')
    return c


def server(db):
    """A session with the server's own role, the one lib/supabase/admin uses."""
    c = db.client()
    c.q('set role service_role')
    return c


def member(db, n):
    """A signed-in member's own session: row security and the member write guards apply."""
    c = db.client()
    c.q(f"set role authenticated; select set_config('request.jwt.claim.sub', '{auth_id(n)}', false)")
    return c


def auth_id(n): return f'00000000-0000-4000-a000-{n:012d}'
def profile_id(n): return f'00000000-0000-4000-b000-{n:012d}'


def people(c, count):
    for n in range(1, count + 1):
        c.q(f"insert into auth.users (id,email) values ('{auth_id(n)}','member{n}@example.test');"
            f"insert into public.profiles values ('{profile_id(n)}','{auth_id(n)}','Local Member {n}')")


def event(c, slug, capacity, starts="now() + interval '10 days'", **cols):
    names = ''.join(f',{k}' for k in cols)
    vals = ''.join(f',{v}' for v in cols.values())
    return c.q(f"insert into public.events (title,slug,scope_type,starts_at,capacity{names}) "
               f"values ('Sample Studio night','{slug}','public',{starts},{capacity}{vals}) returning id")
