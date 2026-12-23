-- UNDO A LISTING TAKEDOWN: staff put a listing back the way its lister left it.
--
-- WHY A MIGRATION. A takedown (20270404040100) closes the listing over whatever status it had, so nothing
-- said afterwards whether it had been live, filled, or already closed by its lister. An undo that guessed
-- could reopen a listing its owner had closed. taken_down_from keeps that status, written by the same
-- UPDATE that takes the listing down.
--
-- 1. taken_down_from is the status the lister left the listing in. While it is down, a status the lister
--    sets replaces it, even when that is 'closed' again (a page that still showed it live).
-- 2. marketplace_put_back_listing restores that status and clears the mark in one UPDATE. It takes the
--    taken_down_at the staff member was looking at, so of two people at once one wins, and an old page
--    never undoes a newer takedown. A takedown with no recorded status goes back as closed, and its lister
--    can reopen it. Reports the takedown settled stay settled.
--
-- The new column is not in the browser column grants, so the public API key cannot read it.
--
-- ROLLBACK: drop function marketplace_put_back_listing(uuid, timestamptz); drop the two
--   trg_*_takedown_status triggers and note_listing_takedown_status(); restore
--   marketplace_take_down_listing(uuid) from 20270404040100; drop column taken_down_from on both tables.
begin;

alter table public.market_listings add column if not exists taken_down_from text;
alter table public.listings        add column if not exists taken_down_from text;

comment on column public.market_listings.taken_down_from is
  'The status the lister left this listing in, kept while staff have it down. Null when it is not down.';
comment on column public.listings.taken_down_from is
  'The status the lister left this listing in, kept while staff have it down. Null when it is not down.';

-- Fires only when an UPDATE names one of these columns, so an edit to the title or photos changes nothing.
create or replace function public.note_listing_takedown_status()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.taken_down_from is distinct from old.taken_down_from and current_user in ('anon', 'authenticated') then
    raise exception 'Only Frequency staff can take a listing down or put it back.' using errcode = '42501';
  end if;
  if old.taken_down_at is not null and new.taken_down_at is not null then
    new.taken_down_from := new.status;
  end if;
  return new;
end $$;
revoke execute on function public.note_listing_takedown_status() from public, anon, authenticated;

drop trigger if exists trg_market_listings_takedown_status on public.market_listings;
create trigger trg_market_listings_takedown_status
  before update of status, taken_down_from on public.market_listings
  for each row execute function public.note_listing_takedown_status();

drop trigger if exists trg_listings_takedown_status on public.listings;
create trigger trg_listings_takedown_status
  before update of status, taken_down_from on public.listings
  for each row execute function public.note_listing_takedown_status();

-- As 20270404040100, plus the status it closes over. A listing that is already down is left as it is, so a
-- second takedown never replaces that status, and its waiting reports are still settled.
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
     set taken_down_from = status, status = 'closed', taken_down_at = now()
   where id = p_listing and taken_down_at is null
  returning 'housing' into v_found;
  if v_found is null then
    select 'housing' into v_found from public.listings where id = p_listing;
  end if;

  if v_found is null then
    update public.market_listings
       set taken_down_from = status, status = 'closed', taken_down_at = now(), updated_at = now()
     where id = p_listing and taken_down_at is null
    returning 'classified' into v_found;
  end if;
  if v_found is null then
    select 'classified' into v_found from public.market_listings where id = p_listing;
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

-- Returns the status the listing went back to, 'changed' when that takedown is no longer in place (someone
-- else undid it, or it was taken down again since), or null when the lister has deleted the listing.
create or replace function public.marketplace_put_back_listing(p_listing uuid, p_taken_down_at timestamptz)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
begin
  update public.listings
     set status = coalesce(taken_down_from, 'closed'), taken_down_at = null, taken_down_from = null
   where id = p_listing and taken_down_at = p_taken_down_at
  returning status into v_status;

  if v_status is null then
    update public.market_listings
       set status = coalesce(taken_down_from, 'closed'), taken_down_at = null, taken_down_from = null, updated_at = now()
     where id = p_listing and taken_down_at = p_taken_down_at
    returning status into v_status;
  end if;

  if v_status is null and (
    exists (select 1 from public.listings where id = p_listing)
    or exists (select 1 from public.market_listings where id = p_listing)
  ) then
    return 'changed';
  end if;
  return v_status;
end $$;
revoke execute on function public.marketplace_put_back_listing(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.marketplace_put_back_listing(uuid, timestamptz) to service_role;

commit;
