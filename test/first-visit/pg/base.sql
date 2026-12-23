-- Stub base for the first-visit journey. These tables stand in for the ones created by the first
-- migrations, which need PostGIS and pgvector and so cannot load here. Only the columns the journey
-- reads are present. Everything after this file is the repo's own migration text, see schema.ts.
create extension if not exists pgcrypto with schema extensions;
create type public.community_role as enum ('member', 'crew', 'host', 'guide', 'mentor', 'admin', 'janitor');

create function public.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- File storage is not part of this journey. One migration registers a bucket and its policies.
create schema if not exists storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;

create table auth.users (id uuid primary key default gen_random_uuid(), email text);

create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid references auth.users(id) on delete cascade,
  display_name text not null,
  handle text unique not null,
  avatar_url text,
  community_role public.community_role default 'member',
  community_level text,
  web_role text not null default 'none',
  membership_tier text not null default 'free',
  current_season_zaps int not null default 0,
  lifetime_zaps int not null default 0,
  lifetime_gems int not null default 0,
  current_streak int not null default 0,
  meta jsonb default '{}',
  home_lat double precision, home_lng double precision, home_label text, home_timezone text,
  feed_radius_m int,
  is_active boolean default true,
  is_demo boolean not null default false,
  suspended_at timestamptz,
  verified_at timestamptz,
  verification_method text,
  banned_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table public.spaces (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  type text not null default 'business',
  status text not null default 'active',
  visibility text not null default 'public',
  owner_profile_id uuid references public.profiles(id),
  parent_id uuid references public.spaces(id),
  preferences jsonb not null default '{}',
  entitlements jsonb not null default '{}',
  plan text,
  entity_id uuid,
  brand_name text,
  brand_logo_url text,
  brand_logo_asset_id uuid,
  brand_accent text,
  -- The rest of lib/spaces/store.ts COLS_FULL.
  feature_roles jsonb, mode_variant text, cover_image_url text, cover_image_asset_id uuid, tagline text,
  city text, about text, time_zone text, street text, region text, postal_code text, country text,
  latitude double precision, longitude double precision, location_precision text,
  skin jsonb,
  domain text,
  network_connected boolean not null default false,
  enabled_verticals text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table public.circles (
  id uuid primary key default gen_random_uuid(),
  slug text unique, name text, host_id uuid references public.profiles(id),
  hub_id uuid, space_id uuid references public.spaces(id), status text default 'active'
);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  host_id uuid references public.profiles(id),
  scope_id uuid not null,
  scope_type text not null,
  location text,
  venue_name text,
  street text,
  city text,
  region text,
  starts_at timestamptz not null,
  ends_at timestamptz,
  slug text unique not null,
  is_cancelled boolean default false,
  time_zone text not null default 'UTC',
  status text not null default 'published',
  theme jsonb not null default '{}',
  category text,
  cover_image_url text,
  details jsonb not null default '{}',
  join_mode text not null default 'rsvp',
  recurrence_type text not null default 'none',
  removed_at timestamptz,
  posted_by_profile_id uuid references public.profiles(id),
  journey_id uuid,
  parent_event_id uuid references public.events(id) on delete cascade,
  space_id uuid references public.spaces(id),
  host_space_id uuid references public.spaces(id),
  created_at timestamptz default now()
);

create table public.event_rsvps (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'going',
  created_at timestamptz default now(),
  unique (event_id, profile_id)
);
alter table public.event_rsvps enable row level security;

create table public.gem_config (
  action_type text primary key, gems_amount int not null default 1, daily_cap int,
  description text not null default '', is_active boolean not null default true
);
create table public.zap_config (
  action_type text primary key, zaps_amount int not null default 1, daily_cap int,
  is_active boolean not null default true, description text
);
create table public.gem_transactions (
  id uuid primary key default gen_random_uuid(), profile_id uuid not null references public.profiles(id),
  action_type text not null, amount int not null, metadata jsonb default '{}', created_at timestamptz not null default now()
);
create table public.zap_transactions (like public.gem_transactions including all);
insert into public.gem_config values ('event_attend', 5, null, 'stub', true), ('event_rsvp', 1, 1, 'stub', true);
insert into public.zap_config values ('event_attend', 5, null, true, 'stub'), ('regular_visit', 5, 1, true, 'stub');

create table public.partners (id uuid primary key default gen_random_uuid(), name text);
create table public.nodes (id uuid primary key default gen_random_uuid());

create table public.notifications (
  id uuid primary key default gen_random_uuid(), recipient_id uuid references public.profiles(id),
  actor_id uuid references public.profiles(id), type text, title text, body text, link text, data jsonb,
  read_at timestamptz, created_at timestamptz not null default now()
);
create table public.event_question_answers (
  id uuid primary key default gen_random_uuid(), event_id uuid, question_id uuid, profile_id uuid, answer text,
  updated_at timestamptz not null default now()
);

create table public.space_membership_tiers (id uuid primary key default gen_random_uuid(), space_id uuid references public.spaces(id));

-- Read once by the stewardships backfill, empty here.
create table public.hubs (id uuid primary key default gen_random_uuid(), guide_id uuid);
create table public.nexuses (id uuid primary key default gen_random_uuid(), mentor_id uuid);

-- Named only by an index in events_security_hardening.
create table public.event_blurb_cache (event_id uuid);
create table public.circle_field_transactions (profile_id uuid);

-- The member helpers the RLS policies call, over the stub tables above.
create function public.get_my_profile_id() returns uuid language sql stable security definer set search_path = '' as
  $$ select id from public.profiles where auth_user_id = auth.uid() limit 1 $$;
create function public.get_my_role() returns public.community_role language sql stable security definer set search_path = '' as
  $$ select community_role from public.profiles where auth_user_id = auth.uid() limit 1 $$;
create function public.get_my_circle_ids() returns uuid[] language sql stable as $$ select '{}'::uuid[] $$;
create function public.get_my_region_id() returns uuid language sql stable as $$ select null::uuid $$;
create schema if not exists private;
create function private.get_my_profile_id() returns uuid language sql stable security definer set search_path = '' as
  $$ select public.get_my_profile_id() $$;
create function private.get_my_role() returns public.community_role language sql stable security definer set search_path = '' as
  $$ select public.get_my_role() $$;
create function public.get_my_web_role() returns text language sql stable security definer set search_path = '' as
  $$ select web_role from public.profiles where auth_user_id = auth.uid() limit 1 $$;
create function private.get_my_web_role() returns text language sql stable security definer set search_path = '' as
  $$ select web_role from public.profiles where auth_user_id = auth.uid() limit 1 $$;
grant usage on schema private to anon, authenticated, service_role;

-- The joint visit fixture exercises the chain and attendance migrations on minimal appointments.
alter table auth.users add column email_confirmed_at timestamptz;
create table public.space_bookings (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id),
  member_profile_id uuid references public.profiles(id),
  starts_at timestamptz not null, ends_at timestamptz not null,
  status text not null, cancelled_at timestamptz,
  product_id uuid, order_id uuid, service_type_id uuid,
  rescheduled_from uuid references public.space_bookings(id)
);

create table public.commerce_orders (id uuid primary key, status text not null);

-- Foreign key target for opt-in vacancy alerts on the first visit.
create table public.space_service_types (id uuid primary key);
