-- Apply before deploying the Space editor. Only a scheduler-created switch
-- with an unchanged snapshot can be cancelled. Admin campaigns stay separate.
create table if not exists public.space_qr_switches (
  code_id uuid primary key references public.qr_codes(id) on delete cascade,
  version uuid not null default gen_random_uuid(),
  space_id uuid not null, slug text not null, before_url text not null,
  after_url text not null, scheduled_at timestamptz not null
);
alter table public.space_qr_switches enable row level security;
revoke all on public.space_qr_switches from public, anon, authenticated;
grant select, insert, update, delete on public.space_qr_switches to service_role;

create or replace function public.space_qr_switch(
  _space uuid, _actor uuid, _code uuid, _slug text, _before text,
  _op text, _after text, _at timestamptz, _version uuid, _cap integer
) returns text language plpgsql security invoker set search_path = '' as $$
declare
  q public.qr_codes%rowtype;
  v uuid;
  t timestamptz;
  own uuid;
begin
  -- Serialize the count and write across every editor in this Space.
  select owner_profile_id into own from public.spaces where id=_space and status='active' and type <> 'root' for update;
  if not found or _actor is null then return 'denied'; end if;
  if own is distinct from _actor then
    perform 1 from public.space_members where space_id=_space and profile_id=_actor
      and status='active' and role in ('editor','moderator','admin') for share;
    if not found then return 'denied'; end if;
  end if;
  select * into q from public.qr_codes where id=_code and space_id=_space and slug=_slug
    and target_url=_before and destination_type='url' and purpose is null and splash is null
    and campaign_id is null and template_id is null and source_tag is null and page_path is null
    and partner_id is null and event_id is null and circle_id is null and node_id is null for update;
  if not found then return 'stale'; end if;
  t := clock_timestamp();
  if _op='schedule' then
    if q.switch_at is not null or q.alt_target_url is not null or not q.active
       or exists(select 1 from public.entry_point_variants where qr_code_id=_code and active)
       then return 'stale'; end if;
    if _at is null or not isfinite(_at) or _at <= t or _at >= q.valid_until or _at <= q.valid_from
       or _after is null or _after=_before or _after !~* '^(https?://[^/]|/([^/]|$))'
       then return 'invalid'; end if;
    if _cap is not null and (select count(*) from public.qr_codes where space_id=_space
       and switch_at>t and alt_target_url is not null) >= _cap then return 'full'; end if;
    insert into public.space_qr_switches(code_id,space_id,slug,before_url,after_url,scheduled_at)
      values(_code,_space,_slug,_before,_after,_at)
      on conflict (code_id) do update set version=gen_random_uuid(), space_id=_space,
        slug=_slug, before_url=_before,after_url=_after,scheduled_at=_at;
    update public.qr_codes set switch_at=_at, alt_target_url=_after, updated_at=t where id=_code;
    return 'ok';
  end if;
  select version into v from public.space_qr_switches where code_id=_code and space_id=_space
    and slug=_slug and before_url=_before and after_url=q.alt_target_url and scheduled_at=q.switch_at;
  if not found then return 'stale'; end if;
  if _op='inspect' then return v::text; end if;
  if v is distinct from _version or _op is distinct from 'clear' then return 'stale'; end if;
  -- After the deadline, clearing must keep the live target, never roll back.
  update public.qr_codes set switch_at=null, alt_target_url=null, updated_at=t,
    target_url=case when q.switch_at<=t then q.alt_target_url else q.target_url end where id=_code;
  delete from public.space_qr_switches where code_id=_code;
  return 'ok';
end $$;
revoke all on function public.space_qr_switch(uuid,uuid,uuid,text,text,text,text,timestamptz,uuid,integer) from public, anon, authenticated;
grant execute on function public.space_qr_switch(uuid,uuid,uuid,text,text,text,text,timestamptz,uuid,integer) to service_role;
