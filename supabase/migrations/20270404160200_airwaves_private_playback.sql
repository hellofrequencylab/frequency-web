-- Who may play a priced or members-only recording. This step only ADDS the access rules and the
-- check, so recordings on production keep playing. 20270404170100 closes the public file links,
-- once the code that signs playback is live.
begin;
-- Explicit bindings only. No inference from titles, checkout metadata or email.
create table if not exists public.airwaves_access_rules (
  recording_id uuid primary key references public.recordings(id) on delete cascade,
  product_id uuid references public.commerce_products(id) on delete cascade,
  tier_id uuid references public.space_membership_tiers(id) on delete cascade,
  entitlement_key text,
  valid_from timestamptz not null default now(),
  expires_at timestamptz,
  check (expires_at is null or expires_at > valid_from),
  check ((tier_id is null) = (entitlement_key is null)),
  check (product_id is not null or tier_id is not null)
);
alter table public.airwaves_access_rules enable row level security;
revoke all on public.airwaves_access_rules from public, anon, authenticated;
grant select, insert, update, delete on public.airwaves_access_rules to service_role;
-- Both bindings cascade from their parent, so each needs an index leading with the key
-- or deleting a product or a tier scans every rule. Nullable, so partial.
create index if not exists airwaves_access_rules_product_id_idx
  on public.airwaves_access_rules (product_id) where product_id is not null;
create index if not exists airwaves_access_rules_tier_id_idx
  on public.airwaves_access_rules (tier_id) where tier_id is not null;

-- This read carries no viewer-controlled SQL and no cached entitlement. A tier key and a
-- price on the same recording require BOTH. A refund disqualifies the entire order.
create or replace function public.airwaves_listener_grant(_recording uuid, _space uuid, _listener uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('allowed', true, 'expiresAt', g.expires_at, 'privatePath', a.storage_path)
  from public.airwaves_access_rules g
  join public.recordings r on r.id=g.recording_id
  join public.spaces s on s.id=r.space_id and s.status='active'
  join public.library_assets a on a.id=r.loom_asset_id and a.space_id=s.id
  join storage.buckets b on b.id=a.storage_bucket and b.id='recordings-media' and b.public=false
  where r.id=_recording and s.id=_space and _listener is not null
    and a.status='approved' and length(trim(a.storage_path))>0
    and not exists (select 1 from public.recordings other join public.library_assets file on file.id=other.loom_asset_id
         where other.id<>r.id and file.storage_bucket=a.storage_bucket and file.storage_path=a.storage_path)
    and g.valid_from<=now() and (g.expires_at is null or now()<g.expires_at)
    and g.entitlement_key is not distinct from r.required_entitlement
    and (g.tier_id is null or exists (
      select 1 from public.space_memberships m join public.space_membership_tiers t on t.id=m.tier_id
      where t.space_id=s.id and m.space_id=s.id and m.member_profile_id=_listener
        and m.tier_id=g.tier_id and m.status='active' and m.payment_status='active'))
    and ((coalesce(r.price->>'mode','free')='free' and g.product_id is null and g.tier_id is not null)
      or (r.price->>'mode' in ('fixed','choose') and exists (
        select 1 from public.commerce_orders o join public.commerce_order_items i on i.order_id=o.id
        join public.commerce_products p on p.id=i.product_id
        where o.buyer_profile_id=_listener and o.owner_kind='space' and o.owner_space_id=s.id
          and o.status in ('paid','fulfilled') and o.refunded_at is null and o.amount_cents>0
          and o.created_at>=g.valid_from and i.subtotal_cents>0 and i.qty>0
          and p.id=g.product_id and p.owner_kind='space' and p.owner_space_id=s.id and p.product_kind='digital')));
$$;
revoke all on function public.airwaves_listener_grant(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.airwaves_listener_grant(uuid,uuid,uuid) to service_role;
commit;
