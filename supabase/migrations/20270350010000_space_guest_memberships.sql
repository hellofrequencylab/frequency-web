-- GUEST MEMBERSHIPS (LIVE-3880). A Space website lets a visitor join one of the Space's paid membership tiers with an
-- email alone, the way a guest already buys a ticket (20270345003400) or books a session, without leaving the site for
-- Frequency (owner 2026-12-15: "make sure the membership and events functions stay on the site").
--
-- ── WHY A HOLDING TABLE AND NOT A NULLABLE member_profile_id ────────────────────────────────────────────────────────
-- space_memberships is keyed by a profile everywhere: the one-active partial index, the tier-to-Circle access sync
-- (ADR-859), every member-area read and the console roster. Making member_profile_id nullable would turn each of those
-- into a place a paid guest row could be miscounted or crash a join. A guest membership is instead recorded here, keyed
-- by its Stripe subscription, and becomes a real space_memberships row the moment its buyer proves the address at
-- sign-in (claim_guest_memberships below). Stripe stays the authority on the money; this row is the record of who paid
-- and where the receipt went, and it is what the webhook updates until the claim.
--
-- ── THE CLAIM DOOR ──────────────────────────────────────────────────────────────────────────────────────────────────
-- Doctrine copied from claim_guest_tickets (20270345003400): NO ARGUMENTS, the address is read out of auth.users for
-- auth.uid() only and only when email_confirmed_at is set (ADR-854: a typed address keys nothing), the profile lookup is
-- ORDERED (profiles.auth_user_id is not unique), idempotent by the `claimed_profile_id is null` filter. It returns the
-- (space_id, tier_id) pairs it claimed so the app can grant each tier's linked Circle, which is app-side (ADR-859).
-- A guest row whose buyer already holds an active membership in that Space is left unclaimed rather than raising on
-- the one-active index: the owner sees both in Stripe and a person never holds two memberships of one Space.
--
-- ROLLBACK (together, with the app half in the same deploy):
--   drop function if exists public.claim_guest_memberships();
--   drop table if exists public.space_guest_memberships;
-- Dropping the table destroys the only record of who paid for an unclaimed guest membership: export it first.
--
-- House style: additive and idempotent, RLS on with no policies (service role only), SECURITY DEFINER with a pinned
-- search_path, revoke by role NAME before granting (ADR-959). No em or en dashes.
-- pgTAP: supabase/tests/space_guest_memberships.test.sql.

begin;

create table if not exists public.space_guest_memberships (
  id                      uuid primary key default gen_random_uuid(),
  space_id                uuid not null references public.spaces(id) on delete cascade,
  tier_id                 uuid not null references public.space_membership_tiers(id) on delete restrict,
  guest_email             text not null check (guest_email = lower(btrim(guest_email)) and guest_email like '%_@_%'),
  stripe_subscription_id  text not null unique,
  status                  text not null default 'active' check (status in ('active', 'cancelled')),
  payment_status          text,
  billing_interval        text not null default 'month' check (billing_interval in ('month', 'year')),
  claimed_profile_id      uuid references public.profiles(id) on delete set null,
  claimed_membership_id   uuid references public.space_memberships(id) on delete set null,
  claimed_at              timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

comment on table public.space_guest_memberships is
  'A paid Space membership bought on the Space website with an email alone (LIVE-3880). Keyed by its Stripe subscription; becomes a space_memberships row when the buyer proves the address at sign-in (claim_guest_memberships). Service role only.';

create index if not exists space_guest_memberships_unclaimed_idx
  on public.space_guest_memberships (lower(guest_email))
  where claimed_profile_id is null;
create index if not exists space_guest_memberships_space_idx on public.space_guest_memberships (space_id);
create index if not exists space_guest_memberships_tier_idx on public.space_guest_memberships (tier_id);
create index if not exists space_guest_memberships_profile_idx on public.space_guest_memberships (claimed_profile_id);
create index if not exists space_guest_memberships_membership_idx on public.space_guest_memberships (claimed_membership_id);

alter table public.space_guest_memberships enable row level security;
revoke all on table public.space_guest_memberships from public, anon, authenticated;
grant all on table public.space_guest_memberships to service_role;

create or replace function public.claim_guest_memberships()
returns table (space_id uuid, tier_id uuid)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  v_profile_id uuid;
  v_email      text;
  r            record;
  v_member_id  uuid;
begin
  select p.id into v_profile_id
    from public.profiles p
   where p.auth_user_id = auth.uid()
   order by p.created_at asc nulls last, p.id asc
   limit 1;
  if v_profile_id is null then
    return;
  end if;

  select lower(btrim(u.email)) into v_email
    from auth.users u
   where u.id = auth.uid()
     and u.email_confirmed_at is not null;
  if v_email is null or v_email = '' then
    return;
  end if;

  for r in
    select g.id, g.space_id, g.tier_id, g.stripe_subscription_id, g.payment_status, g.billing_interval
      from public.space_guest_memberships g
     where g.claimed_profile_id is null
       and g.status = 'active'
       and g.guest_email = v_email
     order by g.created_at asc
     for update
  loop
    -- One active membership per person per Space: a buyer who already holds one keeps it, and this row waits.
    if exists (
      select 1 from public.space_memberships m
       where m.space_id = r.space_id and m.member_profile_id = v_profile_id and m.status = 'active'
    ) then
      continue;
    end if;

    insert into public.space_memberships (space_id, member_profile_id, tier_id, status, payment_status, stripe_subscription_id, billing_interval)
    values (r.space_id, v_profile_id, r.tier_id, 'active', r.payment_status, r.stripe_subscription_id, r.billing_interval)
    returning id into v_member_id;

    update public.space_guest_memberships g set
      claimed_profile_id = v_profile_id,
      claimed_membership_id = v_member_id,
      claimed_at = now(),
      updated_at = now()
    where g.id = r.id;

    space_id := r.space_id;
    tier_id := r.tier_id;
    return next;
  end loop;
end;
$$;

revoke execute on function public.claim_guest_memberships() from public, anon, authenticated;
grant execute on function public.claim_guest_memberships() to authenticated;

commit;
