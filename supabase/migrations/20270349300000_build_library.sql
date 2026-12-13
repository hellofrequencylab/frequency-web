-- LIVE-3691 (owner 2026-12-13): /build becomes a gated library of "forward-facing admin pages" (governance,
-- the COO role, partner pitches, later SOPs, PDFs and job descriptions). Not high security, never indexed.
-- A signed-in person who opens an invite link for a role, a category or a single item is granted access
-- for good, and staff can see who holds what on /admin/build-access.
--
--   build_categories     a shelf on the /build index (Governance, Partner pitch, ...)
--   build_items          one page, PDF, doc or link on a shelf, with its path
--   build_roles          a named bundle of shelves and items with one invite link (collab, founder);
--                        all_access means every shelf, including ones added later
--   build_access_grants  who holds what: one row per person per role, category or item, and how they got it
--
-- Every row carries its own invite_token; /build/i/<token> grants whatever the token names.
-- Service role only (lib/build-access/store.ts behind the page gate and the admin page): RLS on, no
-- policies, anon and authenticated revoked. Additive and idempotent; the seed rows use on conflict do nothing.
-- House style: no em or en dashes.

begin;

create table if not exists public.build_categories (
  slug         text primary key check (slug ~ '^[a-z0-9][a-z0-9-]{1,39}$'),
  title        text not null check (char_length(title) between 1 and 80),
  summary      text check (summary is null or char_length(summary) <= 400),
  sort         integer not null default 0,
  invite_token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_at   timestamptz not null default now()
);

create table if not exists public.build_items (
  slug          text primary key check (slug ~ '^[a-z0-9][a-z0-9-]{1,59}$'),
  category_slug text not null references public.build_categories(slug) on update cascade on delete restrict,
  kind          text not null default 'page' check (kind in ('page', 'pdf', 'doc', 'link')),
  title         text not null check (char_length(title) between 1 and 120),
  kicker        text check (kicker is null or char_length(kicker) <= 80),
  summary       text check (summary is null or char_length(summary) <= 400),
  href          text not null check (char_length(href) between 1 and 500),
  image         text check (image is null or char_length(image) <= 500),
  image_alt     text check (image_alt is null or char_length(image_alt) <= 200),
  sort          integer not null default 0,
  invite_token  text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_at    timestamptz not null default now()
);

create index if not exists build_items_category_idx on public.build_items (category_slug, sort);

create table if not exists public.build_roles (
  slug            text primary key check (slug ~ '^[a-z0-9][a-z0-9-]{1,39}$'),
  title           text not null check (char_length(title) between 1 and 80),
  summary         text check (summary is null or char_length(summary) <= 400),
  all_access      boolean not null default false,
  category_slugs  text[] not null default '{}',
  item_slugs      text[] not null default '{}',
  invite_token    text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_at      timestamptz not null default now()
);

create table if not exists public.build_access_grants (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  scope       text not null check (scope in ('role', 'category', 'item')),
  target      text not null check (char_length(target) between 1 and 60),
  granted_via text not null default 'link' check (granted_via in ('link', 'admin')),
  granted_by  uuid references public.profiles(id) on delete set null,
  granted_at  timestamptz not null default now(),
  unique (profile_id, scope, target)
);

create index if not exists build_access_grants_profile_idx on public.build_access_grants (profile_id);
create index if not exists build_access_grants_target_idx on public.build_access_grants (scope, target);
create index if not exists build_access_grants_granted_by_idx on public.build_access_grants (granted_by);

comment on table public.build_categories is 'LIVE-3691: a shelf on the gated /build library. Service role only.';
comment on table public.build_items is 'LIVE-3691: one page, PDF, doc or link on a /build shelf. Service role only.';
comment on table public.build_roles is 'LIVE-3691: a named /build access bundle (collab, founder) with one invite link. Service role only.';
comment on table public.build_access_grants is 'LIVE-3691: who holds which /build role, shelf or item, and how they got it. Service role only.';

alter table public.build_categories enable row level security;
alter table public.build_items enable row level security;
alter table public.build_roles enable row level security;
alter table public.build_access_grants enable row level security;
revoke all on table public.build_categories from public, anon, authenticated;
revoke all on table public.build_items from public, anon, authenticated;
revoke all on table public.build_roles from public, anon, authenticated;
revoke all on table public.build_access_grants from public, anon, authenticated;
grant all on public.build_categories to service_role;
grant all on public.build_items to service_role;
grant all on public.build_roles to service_role;
grant all on public.build_access_grants to service_role;

-- Seed: the pages /build holds today, on two shelves, and the two first roles.
insert into public.build_categories (slug, title, summary, sort) values
  ('governance', 'Governance', 'How Frequency is led and owned, and the open seats.', 10),
  ('partner-pitch', 'Partner pitch', 'The plan, the money and the third spaces, for partners and advisors.', 20)
on conflict (slug) do nothing;

insert into public.build_items (slug, category_slug, kind, title, kicker, summary, href, image, image_alt, sort) values
  ('governance', 'governance', 'page', 'Governance & Org Structure', 'Owners and candidates',
   'Who decides, who runs it, who holds it and who owns it, with the org chart, personnel and open decisions.',
   '/build/governance', '/brand/frequency/photos/day-meditation-circle.jpg', 'A meditation circle outdoors in daylight', 10),
  ('coo', 'governance', 'page', 'Chief Operating Officer', 'Open seat',
   'The role and requirements for the first position after the Janitor. Downloads as a PDF.',
   '/build/governance/coo', '/brand/frequency/photos/gathering-04.jpg', 'A Frequency gathering outdoors', 20),
  ('vision', 'partner-pitch', 'page', 'The Frequency Vision', 'Partner pitch · Encinitas',
   'The whole plan for Frequency in Encinitas in seven chapters. The first Lab opens in 2028.',
   '/build/vision', '/brand/frequency/facilities/biophilic-lounge-day.jpg', 'Inside a Frequency Lab, a concept render', 10),
  ('how', 'partner-pitch', 'page', 'How Frequency works, and where the money comes from', 'Advisor brief',
   'How members, hosts and local businesses meet in one network, the first-year revenue, and two calculators.',
   '/build/how', '/how-assets/photos/gathering-05.jpg', 'A class on a front lawn in Encinitas', 20),
  ('facilities', 'partner-pitch', 'page', 'Frequency third spaces', 'Partner pitch · Third spaces',
   'Concept renders of the hall, lounge, cafe and thermal circuit, and the plan to 2028.',
   '/build/facilities', '/brand/frequency/facilities/hall-stage-night.jpg', 'The hall at night, a concept render', 30),
  ('lab', 'partner-pitch', 'page', 'The Lab', 'Partner pitch · The Lab',
   'The third space the community is planning for 2028: heat then cold with other people, three rooms.',
   '/build/lab', '/images/site/lab-thermal.jpg', 'The thermal circuit of the Lab, a concept render', 40)
on conflict (slug) do nothing;

insert into public.build_roles (slug, title, summary, all_access, category_slugs) values
  ('founder', 'Founder', 'Everything in /build, including shelves added later.', true, '{}'),
  ('collab', 'Collaborator', 'Governance and the partner pitch.', false, '{governance,partner-pitch}')
on conflict (slug) do nothing;

commit;
