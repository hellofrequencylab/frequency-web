-- CLASSIFIEDS AND HOUSING: exact places stay on the server, and a staff takedown holds.
--
-- 1. PLACE. The row policies let anyone read an ACTIVE listing, and RLS cannot hide a column, so the
--    public API key read what the pages promise to keep back: market_listings.pickup_address, the exact
--    latitude and longitude on both tables, and housing_listings.address_line (which the page shows only
--    to a signed-in member, and only when the lister chose "exact"). Every app read of these three tables
--    goes through the service role, and the housing match functions are SECURITY DEFINER, so the browser
--    roles lose the columns and nothing that ships loses a read. Column lists are restated in full because
--    a column revoke against a table grant does nothing (20270129000000). A NEW public column needs its
--    own grant.
-- 2. TAKEDOWN. Closing a reported listing was the lister's own status, so the lister could reopen it.
--    taken_down_at records the staff decision; a listing carrying it cannot go live again, and a browser
--    session cannot set or clear it. The function closes the listing and settles its open reports in one
--    transaction, so neither half can land alone. Calling it twice changes nothing the second time.
--
-- ROLLBACK: drop function marketplace_take_down_listing(uuid); drop the two triggers and
--   guard_listing_takedown(); drop column taken_down_at on both tables; re-grant the removed columns.
begin;

alter table public.market_listings add column if not exists taken_down_at timestamptz;
alter table public.listings        add column if not exists taken_down_at timestamptz;

comment on column public.market_listings.taken_down_at is
  'Set when staff took this listing down after a report. The listing cannot be reopened while it is set.';
comment on column public.listings.taken_down_at is
  'Set when staff took this listing down after a report. The listing cannot be reopened while it is set.';

revoke select on public.market_listings from anon, authenticated;
grant select (
  id, author_id, title, description, kind, category, price_note, status, images, neighborhood, city,
  circle_id, created_at, updated_at, claimed_by, claimed_at, details, pickup_precision, taken_down_at
) on public.market_listings to anon, authenticated;

revoke select on public.listings from anon, authenticated;
grant select (
  id, vertical, owner_profile_id, entity_id, title, description, status, images, price_note, category,
  neighborhood, city, circle_id, created_at, updated_at, claimed_by, claimed_at, taken_down_at
) on public.listings to anon, authenticated;

revoke select on public.housing_listings from anon, authenticated;
grant select (
  listing_id, listing_type, rent_cents, deposit_cents, bedrooms, bathrooms, room_type, lease_months,
  available_from, furnished, pets_ok, utilities_included, household_size, preferences, property_type, sqft,
  amenities, smoking_ok, cannabis_ok, details, parking, laundry, bathrooms_shared, move_in_costs_cents,
  min_stay_months, max_occupants, accessibility, address_precision
) on public.housing_listings to anon, authenticated;

create or replace function public.guard_listing_takedown()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.taken_down_at is distinct from (case when tg_op = 'UPDATE' then old.taken_down_at end)
     and current_user in ('anon', 'authenticated') then
    raise exception 'Only Frequency staff can take a listing down or put it back.' using errcode = '42501';
  end if;
  if new.taken_down_at is not null and new.status = 'active' then
    raise exception 'This listing was taken down after a report and cannot be reopened.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.guard_listing_takedown() from public, anon, authenticated;

drop trigger if exists trg_market_listings_takedown on public.market_listings;
create trigger trg_market_listings_takedown
  before insert or update on public.market_listings
  for each row execute function public.guard_listing_takedown();

drop trigger if exists trg_listings_takedown on public.listings;
create trigger trg_listings_takedown
  before insert or update on public.listings
  for each row execute function public.guard_listing_takedown();

-- Returns 'classified' or 'housing' for the listing it closed, or null when there is no such listing (its
-- reports are left open, so staff can see why nothing happened and dismiss them).
create or replace function public.marketplace_take_down_listing(p_listing uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_found text;
begin
  update public.listings
     set status = 'closed', taken_down_at = coalesce(taken_down_at, now())
   where id = p_listing
  returning 'housing' into v_found;

  if v_found is null then
    update public.market_listings
       set status = 'closed', taken_down_at = coalesce(taken_down_at, now()), updated_at = now()
     where id = p_listing
    returning 'classified' into v_found;
  end if;

  if v_found is null then
    return null;
  end if;

  update public.marketplace_reports
     set status = 'actioned'
   where target_kind = 'listing' and target_id = p_listing and status in ('open', 'reviewing');
  return v_found;
end $$;
revoke execute on function public.marketplace_take_down_listing(uuid) from public, anon, authenticated;
grant execute on function public.marketplace_take_down_listing(uuid) to service_role;

commit;
