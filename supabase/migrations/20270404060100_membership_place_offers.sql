-- A PLACE OFFERED TO SOMEONE WAITING ON A PAID MEMBERSHIP TIER.
--
-- A paid tier's waitlist can be joined without paying. When a place opens the owner offers it: the member is told, the
-- place is held for them against the tier's member limit, and they become a member only when they pay through the
-- normal checkout. This column is that offer. It counts only while the row's status is 'waitlist'.
--
-- claim_guest_memberships is replaced with one change: a person who is on this Space's waitlist and paid on the
-- website as a guest now gets their membership at sign-in. Before, their waitlist row held the one open row per person
-- per Space, so the claim failed.
--
-- Apply before the code that reads the column. Safe to run twice.
-- ROLLBACK: alter table public.space_memberships drop column if exists place_offered_at; then re-create
-- claim_guest_memberships from 20270350010000_space_guest_memberships.sql.

begin;

alter table public.space_memberships add column if not exists place_offered_at timestamptz;

comment on column public.space_memberships.place_offered_at is
  'When a place on a paid tier was offered to this waitlisted member. Holds a place while status is waitlist; they join by paying.';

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

    -- They paid, so a waitlist spot here has done its job. Close it: only one open row is allowed per person per Space.
    update public.space_memberships w set status = 'cancelled'
     where w.space_id = r.space_id and w.member_profile_id = v_profile_id and w.status = 'waitlist';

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
