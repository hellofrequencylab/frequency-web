-- One person, one live booking per service and start time. A by-turns service with two free hosts
-- let a double submit (or a retry after a lost reply) take both hosts, because the overlap rules
-- judge each host alone. The app checks first; this is the guard when two requests arrive together.
--
-- A trigger, not a unique index: an existing duplicate must not stop this from being applied. The
-- advisory lock serializes only requests for the same person, service and time. A moved booking is
-- in its original's chain and is never compared with it.
--
-- ROLLBACK: drop trigger space_bookings_z_same_booker on public.space_bookings;
--           drop function public.space_bookings_same_booker();
-- Additive and idempotent. Requires chain_id (20270346280000). The trigger name sorts after
-- space_bookings_set_chain_id, so chain_id is set when it runs.
begin;

create or replace function public.space_bookings_same_booker()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  who text := coalesce(new.member_profile_id::text, lower(btrim(new.guest_email)));
begin
  if who is null or new.status not in ('confirmed', 'pending') then return new; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    pg_catalog.concat_ws('|', 'space_bookings_same_booker', new.space_id, who, new.service_type_id,
      extract(epoch from new.starts_at)), 0));
  if exists (
    select 1 from public.space_bookings b
     where b.space_id = new.space_id
       and b.starts_at = new.starts_at
       and b.status in ('confirmed', 'pending')
       and b.service_type_id is not distinct from new.service_type_id
       and coalesce(b.member_profile_id::text, lower(btrim(b.guest_email))) = who
       and b.chain_id <> new.chain_id
  ) then
    raise exception 'space_bookings_same_booker' using errcode = '23505';
  end if;
  return new;
end
$$;

revoke execute on function public.space_bookings_same_booker() from public, anon, authenticated;

drop trigger if exists space_bookings_z_same_booker on public.space_bookings;
create trigger space_bookings_z_same_booker
  before insert on public.space_bookings
  for each row execute function public.space_bookings_same_booker();

commit;
