-- SEO TRACKER (LIVE-4540, owner 2026-12-18: "an SEO tracker like SEMrush ... track mine in comparison to competition").
--
-- Three tables behind the Insights Search tab:
--
--   seo_competitors   the sites we compare against, by bare domain (meetup.com). A subdomain of a listed domain counts
--                     as that competitor.
--   seo_keywords      the searches we watch. intent says who searches it (local attendee, host, brand). location is
--                     the place the weekly check searches from, so a local search is read from San Diego and a host
--                     search from the whole country. source records whether a person added it, it came from the
--                     starter list, or the weekly job copied it from our best Search Console queries.
--   seo_rank_checks   one row per keyword per check day: the provider task, then our best position and URL, and the
--                     top results (position, domain, url, title) the provider returned. Pending rows are collected
--                     by the next run (the cheap queue answers within minutes, the job runs daily).
--
-- Service role only: the admin page reads through the staff-gated server, and the cron writes. No member data.
-- Additive and idempotent. Rollback: drop table public.seo_rank_checks, public.seo_keywords, public.seo_competitors.
-- House style: no em or en dashes.

begin;

create table if not exists public.seo_competitors (
  id          uuid primary key default gen_random_uuid(),
  domain      text not null unique check (domain ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?([.][a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' and char_length(domain) <= 120),
  label       text not null check (char_length(label) between 1 and 80),
  created_at  timestamptz not null default now()
);

create table if not exists public.seo_keywords (
  id          uuid primary key default gen_random_uuid(),
  keyword     text not null check (char_length(keyword) between 2 and 120 and keyword = lower(btrim(keyword))),
  intent      text not null default 'local' check (intent in ('local', 'host', 'brand', 'other')),
  location    text not null default 'San Diego,California,United States' check (char_length(location) between 2 and 120),
  source      text not null default 'manual' check (source in ('manual', 'starter', 'search_console')),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  constraint seo_keywords_keyword_location_key unique (keyword, location)
);

create table if not exists public.seo_rank_checks (
  id            uuid primary key default gen_random_uuid(),
  keyword_id    uuid not null references public.seo_keywords(id) on delete cascade,
  checked_on    date not null,
  provider      text not null check (provider in ('dataforseo')),
  task_id       text check (task_id is null or char_length(task_id) <= 120),
  status        text not null default 'pending' check (status in ('pending', 'done', 'failed')),
  our_position  integer check (our_position is null or our_position between 1 and 200),
  our_url       text check (our_url is null or char_length(our_url) <= 2048),
  results       jsonb not null default '[]'::jsonb check (jsonb_typeof(results) = 'array'),
  error         text check (error is null or char_length(error) <= 300),
  created_at    timestamptz not null default now(),
  completed_at  timestamptz,
  constraint seo_rank_checks_one_per_day unique (keyword_id, checked_on)
);

create index if not exists seo_rank_checks_pending_idx on public.seo_rank_checks (created_at) where status = 'pending';
create index if not exists seo_rank_checks_day_idx on public.seo_rank_checks (checked_on desc);

comment on table public.seo_competitors is 'LIVE-4540: sites the Insights Search tab compares our rankings against. Service role only.';
comment on table public.seo_keywords is 'LIVE-4540: searches the weekly rank check watches. Service role only.';
comment on table public.seo_rank_checks is 'LIVE-4540: one rank check per keyword per day (our position + top results). Service role only.';

alter table public.seo_competitors enable row level security;
alter table public.seo_keywords enable row level security;
alter table public.seo_rank_checks enable row level security;
revoke all on table public.seo_competitors from public, anon, authenticated;
revoke all on table public.seo_keywords from public, anon, authenticated;
revoke all on table public.seo_rank_checks from public, anon, authenticated;
grant all on public.seo_competitors to service_role;
grant all on public.seo_keywords to service_role;
grant all on public.seo_rank_checks to service_role;

-- Starter competitors: the ones the /vs pages already name, plus the local listing site. Editable on the page.
insert into public.seo_competitors (domain, label) values
  ('meetup.com', 'Meetup'),
  ('eventbrite.com', 'Eventbrite'),
  ('partiful.com', 'Partiful'),
  ('luma.com', 'Luma'),
  ('mightynetworks.com', 'Mighty Networks'),
  ('facebook.com', 'Facebook Groups'),
  ('allevents.in', 'AllEvents')
on conflict (domain) do nothing;

-- Starter keywords. Local searches read from San Diego; host and brand searches from the whole country.
insert into public.seo_keywords (keyword, intent, location, source)
select k, i, case when i = 'local' then 'San Diego,California,United States' else 'United States' end, 'starter'
from (values
  ('things to do in encinitas', 'local'),
  ('things to do in encinitas this weekend', 'local'),
  ('events in encinitas', 'local'),
  ('encinitas events this week', 'local'),
  ('things to do in north county san diego', 'local'),
  ('north county san diego events', 'local'),
  ('things to do in carlsbad this weekend', 'local'),
  ('things to do in oceanside this weekend', 'local'),
  ('san diego events this weekend', 'local'),
  ('free events san diego', 'local'),
  ('sound bath encinitas', 'local'),
  ('sound bath san diego', 'local'),
  ('sound bath near me', 'local'),
  ('breathwork encinitas', 'local'),
  ('breathwork san diego', 'local'),
  ('meditation encinitas', 'local'),
  ('meditation groups san diego', 'local'),
  ('ecstatic dance san diego', 'local'),
  ('ecstatic dance encinitas', 'local'),
  ('cacao ceremony san diego', 'local'),
  ('womens circle san diego', 'local'),
  ('mens group san diego', 'local'),
  ('yoga encinitas', 'local'),
  ('wellness events san diego', 'local'),
  ('workshops encinitas', 'local'),
  ('community events encinitas', 'local'),
  ('meet new people san diego', 'local'),
  ('how to make friends in san diego', 'local'),
  ('spiritual community san diego', 'local'),
  ('healing events san diego', 'local'),
  ('meetup alternative', 'host'),
  ('meetup alternatives free', 'host'),
  ('eventbrite alternative', 'host'),
  ('eventbrite alternative free', 'host'),
  ('partiful alternative', 'host'),
  ('luma alternative', 'host'),
  ('mighty networks alternative', 'host'),
  ('facebook groups alternative', 'host'),
  ('free event page', 'host'),
  ('free event rsvp page', 'host'),
  ('create an event page free', 'host'),
  ('how to start a circle', 'host'),
  ('how to start a womens circle', 'host'),
  ('how to start a meditation group', 'host'),
  ('how to host a sound bath', 'host'),
  ('community platform for wellness practitioners', 'host'),
  ('website for wellness practitioners', 'host'),
  ('website builder for coaches', 'host'),
  ('booking page for healers', 'host'),
  ('community app for local groups', 'host'),
  ('frequency local', 'brand'),
  ('frequencylocal', 'brand'),
  ('frequency community app', 'brand')
) as s(k, i)
on conflict (keyword, location) do nothing;

commit;
