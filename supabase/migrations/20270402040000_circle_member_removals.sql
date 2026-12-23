-- A Circle remembers who was removed from it. PROPOSAL: tested on a disposable local Postgres only.
--
-- WHY. A private Circle's door is an active `memberships` row, and every way in writes one: Join, an
-- invite link, a QR code, a paid tier's grant and its replayed webhooks. Deleting the row therefore
-- removes nobody for long: the link they already hold puts them straight back. The fact that has to
-- survive is the removal itself, and it has to be read where every writer passes.
--
-- WHAT THIS ADDS
--   1. circle_removals: one row per (circle, person). Service role only.
--   2. A BEFORE trigger on memberships: a removed person cannot become active, whoever is writing.
--      It locks the circle row first, the same lock the removal takes, so a join racing a removal
--      always ends removed.
--   3. remove_circle_member / readmit_circle_member: atomic, safe to call twice, service role only.
--   4. can_enter_circle: a Space seat or paid membership no longer reopens a Circle the person was
--      removed from. Host, Space steward and platform staff arms are unchanged.
--   5. Ending a membership (removed, left, or a lapsed tier) also ends the Circle's chat room seats,
--      which are their own rows and used to outlive it.
--   6. Posting into a closed Circle, reacting to a members-only post, and answering a members-only event, need the same access as
--      reading it. Withdrawing an answer always stays possible.
--
-- Additive and idempotent. Nobody is removed by applying it, so every Circle behaves as before.
--
-- ROLLBACK: drop trigger trg_a_circle_removal on public.memberships; drop trigger
--   trg_memberships_close_rooms on public.memberships; drop the "circle access" policies on
--   event_rsvps (two) and posts (one); re-run can_enter_circle from 20270319000000 and can_react_on_post from
--   20270346030000; drop the functions below; drop table public.circle_removals.

begin;

-- 1. The record
create table if not exists public.circle_removals (
  circle_id  uuid not null references public.circles (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  removed_by uuid references public.profiles (id) on delete set null,
  removed_at timestamptz not null default now(),
  primary key (circle_id, profile_id)
);
create index if not exists circle_removals_profile_idx on public.circle_removals (profile_id);
create index if not exists circle_removals_removed_by_idx on public.circle_removals (removed_by)
  where removed_by is not null;

comment on table public.circle_removals is
  'People a Circle''s Host or moderators removed. While a row exists the person cannot become an active member again by any route (join, invite link, QR, tier grant). RLS on with no policy: service role only.';

alter table public.circle_removals enable row level security;
revoke all on public.circle_removals from public, anon, authenticated;
grant select, insert, update, delete on public.circle_removals to service_role;

-- 2. The one gate every membership writer passes
create or replace function public.refuse_removed_circle_member()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  if new.status is distinct from 'active' then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and old.status is not distinct from 'active'
     and old.circle_id = new.circle_id
     and old.profile_id = new.profile_id then
    return new;
  end if;

  -- The lock remove_circle_member holds. The read below is a new statement, so it sees a removal
  -- that committed while this waited.
  perform 1 from public.circles where id = new.circle_id for update;

  if exists (
    select 1 from public.circle_removals r
    where r.circle_id = new.circle_id and r.profile_id = new.profile_id
  ) then
    raise exception 'circle_removed' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function public.refuse_removed_circle_member() from public, anon, authenticated;

drop trigger if exists trg_a_circle_removal on public.memberships;
create trigger trg_a_circle_removal
  before insert or update of status, circle_id, profile_id on public.memberships
  for each row execute function public.refuse_removed_circle_member();

-- 3. Remove, and let back in
create or replace function public.remove_circle_member(
  p_circle_id uuid, p_profile_id uuid, p_removed_by uuid
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_host    uuid;
  v_deleted integer;
  v_freed   uuid[];
begin
  select host_id into v_host from public.circles where id = p_circle_id for update;
  if not found then
    return jsonb_build_object('outcome', 'no_circle');
  end if;
  if v_host is not null and v_host = p_profile_id then
    return jsonb_build_object('outcome', 'is_host');
  end if;

  delete from public.memberships
   where circle_id = p_circle_id and profile_id = p_profile_id;
  get diagnostics v_deleted = row_count;

  if v_deleted = 0 then
    -- A second call, a double tap or a replay. Nothing is written twice.
    if exists (select 1 from public.circle_removals
                where circle_id = p_circle_id and profile_id = p_profile_id) then
      return jsonb_build_object('outcome', 'already_removed');
    end if;
    return jsonb_build_object('outcome', 'not_member');
  end if;

  insert into public.circle_removals (circle_id, profile_id, removed_by)
  values (p_circle_id, p_profile_id, p_removed_by)
  on conflict (circle_id, profile_id) do nothing;

  -- Links they made are theirs to hand out, so they stop working too.
  update public.invite_links
     set is_active = false
   where circle_id = p_circle_id and created_by = p_profile_id and is_active;

  -- Their seats at the Circle's coming members-only gatherings. A seat that came from a ticket is
  -- left alone: money changed hands and the refund is the host's decision.
  with held as (
    select r.id, r.event_id, r.status
      from public.event_rsvps r
      join public.events e on e.id = r.event_id
     where r.profile_id = p_profile_id
       and r.status in ('going', 'maybe', 'waitlist')
       and r.from_ticket_id is null
       and e.scope_type = 'circle'
       and e.scope_id = p_circle_id
       and e.visibility = 'circle_only'
       and e.host_id is distinct from p_profile_id
       and e.starts_at > now()
       for update of r
  ), withdrawn as (
    update public.event_rsvps r
       set status = 'not_going', plus_ones = 0
      from held
     where r.id = held.id
  )
  select coalesce(array_agg(event_id) filter (where status = 'going'), '{}'::uuid[])
    into v_freed from held;

  return jsonb_build_object('outcome', 'removed', 'freed_event_ids', to_jsonb(v_freed));
end;
$$;

create or replace function public.readmit_circle_member(p_circle_id uuid, p_profile_id uuid)
returns boolean
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  perform 1 from public.circles where id = p_circle_id for update;
  delete from public.circle_removals
   where circle_id = p_circle_id and profile_id = p_profile_id;
  return found;
end;
$$;

revoke all on function public.remove_circle_member(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.readmit_circle_member(uuid, uuid) from public, anon, authenticated;
grant execute on function public.remove_circle_member(uuid, uuid, uuid) to service_role;
grant execute on function public.readmit_circle_member(uuid, uuid) to service_role;

comment on function public.remove_circle_member(uuid, uuid, uuid) is
  'Remove a person from a Circle and remember it. Service role only: the caller has already checked circle.moderate. Safe to repeat. outcome: removed | already_removed | not_member | is_host | no_circle; freed_event_ids lists gatherings where a confirmed seat opened.';
comment on function public.readmit_circle_member(uuid, uuid) is
  'Forget a removal so the person may join again. Adds nobody to the Circle. Service role only.';

-- 4. Entry
create or replace function private.is_removed_from_circle(p_circle_id uuid)
returns boolean
language sql
stable security definer
set search_path to 'public', 'private', 'pg_temp'
as $$
  select exists (
    select 1 from public.circle_removals r
    where r.circle_id = p_circle_id and r.profile_id = private.get_my_profile_id()
  );
$$;
revoke all on function private.is_removed_from_circle(uuid) from public, anon, authenticated;
grant execute on function private.is_removed_from_circle(uuid) to anon, authenticated, service_role;

create or replace function private.can_enter_circle(
  p_circle_id uuid, p_access text, p_space_id uuid, p_host_id uuid
)
returns boolean
language sql
stable security definer
set search_path to 'public', 'private', 'pg_temp'
as $$
  -- Same arms, same order as 20270319000000. Only the two Space-roster arms changed: a removal from
  -- THIS Circle outranks a general Space seat or paid membership.
  select
    coalesce(p_access, 'open') = 'open'
    or p_circle_id = any(coalesce(private.get_my_circle_ids(), '{}'::uuid[]))
    or (p_host_id is not null and p_host_id = private.get_my_profile_id())
    or (coalesce(p_access, 'open') = 'space_members' and private.is_space_member(p_space_id)
        and not private.is_removed_from_circle(p_circle_id))
    or (coalesce(p_access, 'open') = 'space_paid_members' and private.is_space_paid_member(p_space_id)
        and not private.is_removed_from_circle(p_circle_id))
    or private.can_write_space_content(p_space_id)
    or private.get_my_web_role() in ('admin', 'janitor');
$$;

-- 5. The Circle's chat rooms close with the membership
create or replace function public.close_circle_rooms_on_exit()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  if old.status is distinct from 'active' then
    return null;
  end if;
  if tg_op = 'UPDATE' and new.status is not distinct from 'active' then
    return null;
  end if;
  -- The Host's place in the rooms comes from hosting, not from this row.
  if exists (select 1 from public.circles c
              where c.id = old.circle_id and c.host_id = old.profile_id) then
    return null;
  end if;
  delete from public.room_members m
   using public.rooms r
   where m.room_id = r.id
     and m.profile_id = old.profile_id
     and r.visibility = 'circle'
     and r.scope_id = old.circle_id;
  return null;
end;
$$;
revoke all on function public.close_circle_rooms_on_exit() from public, anon, authenticated;

drop trigger if exists trg_memberships_close_rooms on public.memberships;
create trigger trg_memberships_close_rooms
  after delete or update of status on public.memberships
  for each row execute function public.close_circle_rooms_on_exit();

-- 6. Posts, reactions and event answers
-- True unless the scope is a CLOSED Circle the caller neither hosts nor belongs to. Open Circles,
-- walls, regions and events are not this rule's business.
create or replace function private.holds_place_in_scope(p_scope_id uuid)
returns boolean
language sql
stable security definer
set search_path to 'public', 'private', 'pg_temp'
as $$
  select not exists (
    select 1 from public.circles c
    where c.id = p_scope_id
      and c.access <> 'open'
      and c.host_id is distinct from private.get_my_profile_id()
      and not (c.id = any(coalesce(private.get_my_circle_ids(), '{}'::uuid[])))
  );
$$;
revoke all on function private.holds_place_in_scope(uuid) from public, anon, authenticated;
grant execute on function private.holds_place_in_scope(uuid) to authenticated;

create or replace function private.can_react_on_post(p_post_id uuid)
returns boolean
language sql
stable security definer
set search_path to 'public', 'private', 'pg_temp'
as $$
  select not exists (
    select 1 from public.posts p
    where p.id = p_post_id
      and (
        (p.scope_space_id is not null and private.is_banned_from_wall(p.scope_space_id))
        -- A members-only post in a closed Circle needs a place in that Circle.
        or (p.visibility = 'group' and not private.holds_place_in_scope(p.scope_id))
      )
  );
$$;

create or replace function private.can_answer_event(p_event_id uuid)
returns boolean
language sql
stable security definer
set search_path to 'public', 'private', 'pg_temp'
as $$
  select not exists (
    select 1 from public.events e
    where e.id = p_event_id
      and e.visibility = 'circle_only'
      and e.scope_type = 'circle'
      and e.host_id is distinct from private.get_my_profile_id()
      and not (e.scope_id = any(coalesce(private.get_my_circle_ids(), '{}'::uuid[])))
      and not exists (select 1 from public.circles c
                       where c.id = e.scope_id and c.host_id = private.get_my_profile_id())
      and not exists (select 1 from public.event_cohosts h
                       where h.event_id = e.id and h.status = 'accepted'
                         and h.profile_id = private.get_my_profile_id())
  );
$$;
revoke all on function private.can_answer_event(uuid) from public, anon, authenticated;
grant execute on function private.can_answer_event(uuid) to authenticated;

-- A post marked public still lands inside the Circle it is aimed at, so aiming one at a closed Circle
-- needs a place in it.
drop policy if exists "posts: circle access to post" on public.posts;
create policy "posts: circle access to post" on public.posts
  as restrictive for insert to authenticated
  with check (private.holds_place_in_scope(scope_id));

drop policy if exists "event_rsvps: circle access to answer" on public.event_rsvps;
create policy "event_rsvps: circle access to answer" on public.event_rsvps
  as restrictive for insert to authenticated
  with check (private.can_answer_event(event_id));

drop policy if exists "event_rsvps: circle access to change an answer" on public.event_rsvps;
create policy "event_rsvps: circle access to change an answer" on public.event_rsvps
  as restrictive for update to authenticated
  with check (status = 'not_going' or private.can_answer_event(event_id));

commit;
