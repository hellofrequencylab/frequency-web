-- A PAYING MEMBER WAITS FOR A PLACE IN A FULL CIRCLE (Memberships). PROPOSED, tested on a disposable
-- database only (test/local-db/circle_place_waits.py).
--
-- WHY. A membership tier can add its members to a Circle. When that Circle was full the member paid, was
-- left out, and nothing ever tried again.
--
-- WHAT THIS ADDS.
--   * circle_place_waits: one row per member a full Circle turned away, written only then. Someone who left
--     a Circle by choice has no row, so nothing here ever puts them back.
--   * wait_for_circle_place(): writes that row under the Circle's own lock, and offers a place at once if
--     one opened in between, so an opening is never missed.
--   * a trigger on circles: a member leaving lowers member_count and a host can raise member_cap. Either
--     one queues the EXISTING membership_access_sync job for the members who have waited longest, one per
--     open place. The job does the adding, and the cap trigger on memberships still has the last word.
--   * a trigger on memberships: becoming a member by any route ends the wait in the same transaction, so a
--     repeated job finds nothing to do.
--
-- Additive and idempotent. ROLLBACK:
--   drop trigger if exists trg_circle_place_opened on public.circles;
--   drop trigger if exists trg_f_end_circle_place_wait on public.memberships;
--   drop function if exists public.circle_place_opened();
--   drop function if exists public.end_circle_place_wait();
--   drop function if exists public.leave_circle_place_line(uuid);
--   drop function if exists public.wait_for_circle_place(uuid, uuid, uuid);
--   drop function if exists public.offer_circle_places(uuid);
--   drop table if exists public.circle_place_waits;

begin;
set local lock_timeout = '3s';

create table if not exists public.circle_place_waits (
  id         uuid primary key default gen_random_uuid(),
  circle_id  uuid not null references public.circles(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  tier_id    uuid not null references public.space_membership_tiers(id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  unique (circle_id, profile_id, tier_id)
);
create index if not exists circle_place_waits_queue_idx on public.circle_place_waits (circle_id, created_at, id);
create index if not exists circle_place_waits_profile_idx on public.circle_place_waits (profile_id);
create index if not exists circle_place_waits_tier_idx on public.circle_place_waits (tier_id);
alter table public.circle_place_waits enable row level security;
revoke all on table public.circle_place_waits from public, anon, authenticated, service_role;
grant select on public.circle_place_waits to service_role;
comment on table public.circle_place_waits is
  'Paying members a full Circle turned away, longest wait first. Written by wait_for_circle_place() only; ended by becoming a member. Service role only.';

-- Queue the access job for as many waiting members as there are open places.
create or replace function public.offer_circle_places(_circle uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cap    integer;
  v_active integer;
  v_queued integer;
begin
  if not exists (select 1 from public.circle_place_waits w where w.circle_id = _circle) then return 0; end if;
  select c.member_cap into v_cap from public.circles c where c.id = _circle for update;
  if not found then return 0; end if;

  -- Nobody waits on a membership that ended or a tier that no longer opens this Circle.
  delete from public.circle_place_waits w
   where w.circle_id = _circle
     and not exists (
       select 1 from public.space_membership_tiers t
         join public.space_memberships m on m.tier_id = t.id and m.space_id = t.space_id
        where t.id = w.tier_id and t.circle_id = w.circle_id
          and m.member_profile_id = w.profile_id and m.status = 'active');

  select count(*) into v_active from public.memberships m where m.circle_id = _circle and m.status = 'active';
  if v_cap is not null and v_active >= v_cap then return 0; end if;

  -- One offer per person: two tiers can open the same Circle.
  insert into public.notification_queue (kind, max_attempts, payload)
  select 'membership_access_sync', 8,
         jsonb_build_object('spaceId', t.space_id, 'profileId', w.profile_id, 'tierId', w.tier_id, 'waitId', w.id)
    from (select distinct on (x.profile_id) x.* from public.circle_place_waits x
           where x.circle_id = _circle order by x.profile_id, x.created_at, x.id) w
    join public.space_membership_tiers t on t.id = w.tier_id
   order by w.created_at, w.id
   limit (case when v_cap is null then null else v_cap - v_active end);
  get diagnostics v_queued = row_count;
  return v_queued;
end;
$$;
revoke all on function public.offer_circle_places(uuid) from public, anon, authenticated;
grant execute on function public.offer_circle_places(uuid) to service_role;

create or replace function public.wait_for_circle_place(_circle uuid, _profile uuid, _tier uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Whoever leaves this Circle takes the same lock, so either they see this row or this sees their place.
  perform 1 from public.circles c where c.id = _circle for update;
  if not found or exists (select 1 from public.memberships m
      where m.circle_id = _circle and m.profile_id = _profile and m.status = 'active') then return; end if;
  insert into public.circle_place_waits (circle_id, profile_id, tier_id)
  values (_circle, _profile, _tier) on conflict (circle_id, profile_id, tier_id) do nothing;
  perform public.offer_circle_places(_circle);
end;
$$;
revoke all on function public.wait_for_circle_place(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.wait_for_circle_place(uuid, uuid, uuid) to service_role;

-- The job found this member can never be added (they were removed, or the membership ended): the next one
-- in line gets the place.
create or replace function public.leave_circle_place_line(_wait uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_circle uuid;
begin
  delete from public.circle_place_waits w where w.id = _wait returning w.circle_id into v_circle;
  if v_circle is not null then perform public.offer_circle_places(v_circle); end if;
end;
$$;
revoke all on function public.leave_circle_place_line(uuid) from public, anon, authenticated;
grant execute on function public.leave_circle_place_line(uuid) to service_role;

create or replace function public.circle_place_opened()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.offer_circle_places(new.id);
  return null;
end;
$$;
revoke all on function public.circle_place_opened() from public, anon, authenticated;
drop trigger if exists trg_circle_place_opened on public.circles;
create trigger trg_circle_place_opened
  after update of member_count, member_cap on public.circles
  for each row when (
    new.member_count < old.member_count
    or new.member_cap > old.member_cap
    or (new.member_cap is null and old.member_cap is not null))
  execute function public.circle_place_opened();

create or replace function public.end_circle_place_wait()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.circle_place_waits w where w.circle_id = new.circle_id and w.profile_id = new.profile_id;
  return null;
end;
$$;
revoke all on function public.end_circle_place_wait() from public, anon, authenticated;
drop trigger if exists trg_f_end_circle_place_wait on public.memberships;
create trigger trg_f_end_circle_place_wait
  after insert or update of status on public.memberships
  for each row when (new.status = 'active')
  execute function public.end_circle_place_wait();

commit;
