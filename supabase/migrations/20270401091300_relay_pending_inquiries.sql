-- A short-lived independent receipt, written before either the assignment or
-- its outbox fallback. No browser reads or writes the address or question.
create table if not exists public.relay_pending_inquiries (
  space_id uuid not null references public.spaces(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  inquiry_id uuid not null,
  email text not null check (length(email) between 3 and 320),
  question text not null check (length(question) between 1 and 4000),
  retry_at timestamptz not null default (now() + interval '2 minutes'),
  primary key (space_id, contact_id, inquiry_id)
);
create index if not exists relay_pending_due on public.relay_pending_inquiries(retry_at);
-- The primary key leads with space_id, so the contact key needs its own index or
-- deleting a contact scans every pending receipt.
create index if not exists relay_pending_inquiries_contact_id_idx
  on public.relay_pending_inquiries (contact_id);
alter table public.relay_pending_inquiries enable row level security;
revoke all on table public.relay_pending_inquiries from public, anon, authenticated;
grant select, insert, delete, update on table public.relay_pending_inquiries to service_role;

-- A failed insert rolls back the delete. A competing drain skips claimed rows.
-- The worker checks pilot, current Space status and contact identity again.
create or replace function public.recover_relay_inquiries()
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  restored integer;
begin
  with due as (
    select space_id, contact_id, inquiry_id
    from public.relay_pending_inquiries where retry_at <= now()
    order by retry_at limit 25 for update skip locked
  ), claimed as (
    delete from public.relay_pending_inquiries p using due d
    where (p.space_id,p.contact_id,p.inquiry_id)=(d.space_id,d.contact_id,d.inquiry_id)
    returning p.*
  )
  insert into public.notification_queue (kind,dedupe_key,payload,max_attempts,run_after)
    select 'relay_concierge_assignment',
      'relay_concierge_assignment:' || space_id || ':' || contact_id || ':' || inquiry_id,
      jsonb_build_object('spaceId',space_id,'contactId',contact_id,
        'inquiryId',inquiry_id,'email',email,'question',question),8,now()
    from claimed
    on conflict (dedupe_key) where dedupe_key is not null do nothing;
  get diagnostics restored = row_count;
  return restored;
end;
$$;
revoke all on function public.recover_relay_inquiries() from public, anon, authenticated;
grant execute on function public.recover_relay_inquiries() to service_role;
