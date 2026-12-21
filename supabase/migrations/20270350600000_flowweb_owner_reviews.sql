-- Owner review schedules are never email rules. Do not inherit the CRM editor policies.
create table if not exists public.flowweb_owner_reviews (
  id uuid primary key,
  space_id uuid not null references public.spaces(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null,
  action_type text not null check (action_type = 'flowweb.review'),
  trigger_event text not null check (trigger_event = 'flowweb.clock'),
  enabled boolean not null default false,
  action_config jsonb not null check (
    jsonb_typeof(action_config) = 'object' and
    (action_config ->> 'version' = '1' and
     action_config ->> 'id' in ('today','local-pulse','site-improvement') and
     jsonb_typeof(action_config -> 'due') = 'string') is true
  )
);
alter table public.flowweb_owner_reviews enable row level security;
revoke all on public.flowweb_owner_reviews from public, anon, authenticated;
grant select, insert, update, delete on public.flowweb_owner_reviews to service_role;
create unique index if not exists flowweb_review_owner_recipe
  on public.flowweb_owner_reviews (space_id, created_by, (action_config ->> 'id'));
create index if not exists flowweb_review_creator on public.flowweb_owner_reviews (created_by);
create index if not exists flowweb_review_due on public.flowweb_owner_reviews ((action_config ->> 'due')) where enabled;
