-- Ending an accepted partnership closes its bilateral listings. Another Collective can
-- still make either Space eligible to list, but must not keep the old consent alive.
-- Rollback removes this trigger and function only. Never revive a revoked agreement.
begin;
create or replace function public.revoke_departing_partner_listings()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  -- Serialize against the two Space locks taken by validate_collective_cross_listing.
  perform 1 from public.spaces where id in (old.hub_space_id, old.partner_space_id)
    order by id for update;
  update public.collective_cross_listings
    set status='revoked', responded_at=now()
    where status in ('pending','accepted')
      and ((source_space_id=old.hub_space_id and space_id=old.partner_space_id)
        or (source_space_id=old.partner_space_id and space_id=old.hub_space_id));
  return new;
end;
$$;
revoke all on function public.revoke_departing_partner_listings() from public, anon, authenticated, service_role;
drop trigger if exists revoke_departing_partner_listings on public.collective_partners;
create trigger revoke_departing_partner_listings after update on public.collective_partners
  for each row when (old.status='accepted' and new.status='revoked')
  execute function public.revoke_departing_partner_listings();
commit;
