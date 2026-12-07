-- LIVE-3145: owners can change their Space handle (spaces.slug), and every handle a Space used to have keeps
-- working. /spaces/<old>, /spaces/<old>/spotlight and <old>.frequencylocal.com send the visitor to the same page
-- under the new handle (lib/spaces/slug-history.ts). This table remembers each retired handle and the Space it
-- belonged to. An old handle stays reserved for that Space: nobody else can take it, and the Space can take it
-- back. Readable and writable only by the service role. Additive and idempotent.

create table if not exists public.space_slug_history (
  old_slug text primary key check (old_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(old_slug) <= 63),
  space_id uuid not null references public.spaces(id) on delete cascade,
  changed_by uuid references public.profiles(id) on delete set null,
  changed_at timestamptz not null default now()
);
create index if not exists space_slug_history_space_id_idx on public.space_slug_history (space_id);
create index if not exists space_slug_history_changed_by_idx on public.space_slug_history (changed_by) where changed_by is not null;
alter table public.space_slug_history enable row level security;
revoke all on table public.space_slug_history from public;
revoke all on table public.space_slug_history from anon, authenticated;
grant select, insert, update, delete on public.space_slug_history to service_role;

-- The one write that changes a handle, in one transaction: the Space row is locked, the new handle must be free
-- (no live Space holds it and it is no other Space's old handle), the old handle is remembered, and a handle the
-- Space is taking back leaves its history. Shape and reserved words are checked in the app (lib/spaces/handle-rules.ts)
-- before this runs; the shape is checked again here.
create or replace function public.rename_space_slug(p_space_id uuid, p_new_slug text, p_actor uuid)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  current_slug text;
  next_slug text := lower(btrim(coalesce(p_new_slug, '')));
begin
  if next_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(next_slug) not between 2 and 40 then
    raise exception 'Invalid handle' using errcode = '22023';
  end if;
  select s.slug into current_slug from public.spaces s where s.id = p_space_id for update;
  if not found then
    raise exception 'Space not found' using errcode = 'P0002';
  end if;
  if current_slug = next_slug then
    return current_slug;
  end if;
  if exists (select 1 from public.spaces s where s.slug = next_slug and s.id <> p_space_id) then
    raise exception 'Handle taken' using errcode = '23505';
  end if;
  if exists (select 1 from public.space_slug_history h where h.old_slug = next_slug and h.space_id <> p_space_id) then
    raise exception 'Handle taken' using errcode = '23505';
  end if;
  delete from public.space_slug_history h where h.old_slug = next_slug and h.space_id = p_space_id;
  insert into public.space_slug_history (old_slug, space_id, changed_by)
  values (current_slug, p_space_id, p_actor)
  on conflict (old_slug) do update set space_id = excluded.space_id, changed_by = excluded.changed_by, changed_at = now();
  update public.spaces set slug = next_slug where id = p_space_id;
  return current_slug;
end;
$$;
revoke all on function public.rename_space_slug(uuid, text, uuid) from public;
revoke all on function public.rename_space_slug(uuid, text, uuid) from anon, authenticated;
grant execute on function public.rename_space_slug(uuid, text, uuid) to service_role;

-- The emmanuel Space was renamed to consciouscopperarmory by hand on 2026-12-07, before this table existed.
-- Remember its old handle so its old links keep working. No-op if that Space is gone or the old handle is live again.
insert into public.space_slug_history (old_slug, space_id)
select 'emmanuel', s.id from public.spaces s
where s.slug = 'consciouscopperarmory'
  and not exists (select 1 from public.spaces o where o.slug = 'emmanuel')
on conflict (old_slug) do nothing;
