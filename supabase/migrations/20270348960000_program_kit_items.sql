-- Program Library kit (owner 2026-12-09): every Program (a topical_channels row with a blueprint) gets the
-- same set of asset slots, defined in code (lib/programs/kit.ts). This table holds only what staff have
-- written into a slot. A slot with no row shows its filler prompt, so a new Program starts as a complete
-- template with nothing to seed.
--
-- One row per (Program, slot). `status` is the writer's own mark: draft until they call it ready.
-- Service role only: no policies, and anon / authenticated hold no grant (the admin pages read and write
-- through the service-role client after requireAdmin). Additive and idempotent.
-- Rollback: drop table public.program_kit_items;

create table if not exists public.program_kit_items (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.topical_channels(id) on delete cascade,
  slot text not null check (slot ~ '^[a-z][a-z0-9_]{1,40}$'),
  body text not null default '' check (char_length(body) <= 20000),
  image_url text check (image_url is null or image_url ~* '^https?://'),
  link_url text check (link_url is null or link_url ~* '^(https?://|/)'),
  status text not null default 'draft' check (status in ('draft', 'ready')),
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (channel_id, slot)
);

comment on table public.program_kit_items is
  'Program Library kit: what staff wrote into one asset slot of one Program (topical_channels row with template_id). Slot keys and their filler live in lib/programs/kit.ts; a missing row = the slot still shows filler. status draft|ready. Service role only.';

alter table public.program_kit_items enable row level security;
revoke all on table public.program_kit_items from public;
revoke all on table public.program_kit_items from anon, authenticated;
grant all on table public.program_kit_items to service_role;

-- Who last wrote a slot: a nullable attribution key, indexed so a profile delete does not scan.
create index if not exists program_kit_items_updated_by_idx
  on public.program_kit_items (updated_by)
  where updated_by is not null;
