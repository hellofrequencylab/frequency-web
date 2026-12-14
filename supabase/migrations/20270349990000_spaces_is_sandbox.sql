-- LIVE-3781 (owner 2026-12-14): team onboarding gives each teammate one private practice Space, a sandbox,
-- to build demo versions of every feature in. This marks such a Space so every public page, count, email
-- send and payment door can leave it out. Additive and idempotent: one boolean, false for every existing
-- Space, and a partial index over the few sandboxes. RLS and grants unchanged. House style: no em or en dashes.

begin;

alter table public.spaces add column if not exists is_sandbox boolean not null default false;

comment on column public.spaces.is_sandbox is
  'A teammate''s private practice Space (team onboarding). Never public, never counted, never emails anyone but its owner, never takes money.';

create index if not exists spaces_sandbox_owner_idx on public.spaces (owner_profile_id) where is_sandbox;

commit;
