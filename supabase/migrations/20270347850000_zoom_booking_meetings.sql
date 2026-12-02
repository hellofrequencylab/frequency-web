-- ZOOM MEETINGS FOR BOOKINGS (BOOK-024). A host connects their own Zoom account once; a service set to
-- "Zoom" then gets a fresh Zoom meeting on the host's account for every booking. The meeting moves with
-- a reschedule and is deleted on a cancel. When the host has no working connection, the service's own
-- video link (location_value) is the fallback, exactly as before.
--
-- WHAT IS STORED.
--   profile_zoom_connections  one row per person. OAuth tokens and the pending connect nonce are SEALED
--                             (AES-256-GCM under CALENDAR_SYNC_ENCRYPTION_KEY with a Zoom-only binding,
--                             see lib/integrations/zoom/seal.ts). Nothing here is a usable credential
--                             without the server key. Read and written by the server only (service role),
--                             after it has proved the caller is that person. No authenticated grant.
--   space_service_types.meeting_provider   'zoom' or null (null = the plain link, as before).
--   space_bookings.meeting_*  the meeting made for this booking: provider, Zoom's id, the join link, and
--                             whose account holds it (so a cancel deletes it on the right account).
--
-- House style: additive + idempotent (SAFE to re-run). Reached untyped until lib/database.types.ts
-- regenerates (ADR-246). Rollback: drop table public.profile_zoom_connections; alter table
-- public.space_service_types drop column meeting_provider; alter table public.space_bookings drop column
-- meeting_provider, drop column meeting_id, drop column meeting_join_url, drop column meeting_host_profile_id.

create table if not exists public.profile_zoom_connections (
  id                 uuid primary key,
  profile_id         uuid not null references public.profiles(id) on delete cascade,
  state              text not null check (state in ('pending', 'connected', 'broken')),
  zoom_user_id       text check (zoom_user_id is null or char_length(zoom_user_id) <= 200),
  zoom_email         text check (zoom_email is null or char_length(zoom_email) <= 320),
  nonce_hash         text check (nonce_hash is null or nonce_hash ~ '^[0-9a-f]{64}$'),
  nonce_expires_at   timestamptz,
  tokens_ciphertext  text check (tokens_ciphertext is null or (char_length(tokens_ciphertext) <= 40000 and tokens_ciphertext like 'v1.%')),
  last_error         text check (last_error is null or char_length(last_error) <= 300),
  connected_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint profile_zoom_connections_one_per_profile unique (profile_id),
  constraint profile_zoom_connections_state_shape check (
    (state = 'pending' and nonce_hash is not null and nonce_expires_at is not null)
    or (state = 'connected' and nonce_hash is null and tokens_ciphertext is not null)
    or (state = 'broken' and nonce_hash is null)
  )
);

comment on table public.profile_zoom_connections is
  'A person''s Zoom connection for booking meetings (BOOK-024). Tokens sealed. Server (service role) only.';

alter table public.profile_zoom_connections enable row level security;
-- No policies on purpose: only the service role reaches this table.
revoke all on table public.profile_zoom_connections from anon, authenticated;

alter table public.space_service_types
  add column if not exists meeting_provider text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'space_service_types_meeting_provider_check'
  ) then
    alter table public.space_service_types
      add constraint space_service_types_meeting_provider_check
      check (meeting_provider is null or meeting_provider in ('zoom'));
  end if;
end $$;

alter table public.space_bookings
  add column if not exists meeting_provider text,
  add column if not exists meeting_id text,
  add column if not exists meeting_join_url text,
  add column if not exists meeting_host_profile_id uuid references public.profiles(id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'space_bookings_meeting_shape_check'
  ) then
    alter table public.space_bookings
      add constraint space_bookings_meeting_shape_check
      check (
        (meeting_provider is null and meeting_id is null and meeting_join_url is null)
        or (
          meeting_provider = 'zoom'
          and meeting_id ~ '^[0-9]{6,20}$'
          and meeting_join_url ~ '^https://[A-Za-z0-9.-]*zoom\.us/'
          and char_length(meeting_join_url) <= 1000
        )
      );
  end if;
end $$;

create index if not exists space_bookings_meeting_host_idx
  on public.space_bookings (meeting_host_profile_id)
  where meeting_host_profile_id is not null;
