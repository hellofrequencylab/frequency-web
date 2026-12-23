-- Member opt-in only. A vacancy is an invitation to review the time, never a charge.
create table if not exists public.booking_vacancy_alerts (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  service_id uuid not null references public.space_service_types(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  unique (space_id, service_id, profile_id)
);
alter table public.booking_vacancy_alerts enable row level security;
revoke all on public.booking_vacancy_alerts from public, anon, authenticated;
grant select,insert,update,delete on public.booking_vacancy_alerts to service_role;
create index if not exists booking_vacancy_alerts_open
  on public.booking_vacancy_alerts (space_id, service_id, created_at);
-- The open-alerts index leads with space_id, so the service and profile keys each need
-- their own index or deleting a service type or a profile scans every alert.
create index if not exists booking_vacancy_alerts_service_id_idx
  on public.booking_vacancy_alerts (service_id);
create index if not exists booking_vacancy_alerts_profile_id_idx
  on public.booking_vacancy_alerts (profile_id);
