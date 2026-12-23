-- Events: one receipt per guest submit, a guest who gave their place back can come back, and a
-- plain Going gets its feed line. Proven on a disposable PostgreSQL by
-- test/local-db/events_guest_rejoin.py (EVENTS_WITHOUT_FIX=1 shows each defect without this file).
--
-- 1. ONE RECEIPT PER SUBMIT. A double-tapped guest form ran the receipt sender twice, so the guest
--    got two emails, and the second mint rotated the seat token, so the link in the first one was
--    already dead. claim_guest_receipt stamps the seat before the link is minted; the second of two
--    calls inside two minutes gets false and sends nothing. A later resubmit (the guest lost the
--    email) still sends a fresh receipt, as it does today.
-- 2. A GUEST CAN COME BACK. release_guest_seat leaves the row as not_going, and capture_guest_rsvp's
--    conflict branch only filled in a missing name, so the same address could never take a seat
--    again while the form still said "check your email". A not_going guest row is now taken back
--    to going (the capacity trigger still decides going or waitlist, and the waitlist trigger puts
--    them at the back). Only not_going moves: a waitlisted or pending seat is still never moved by a
--    resubmit, and a host's refusal deletes the row (lib/events/admission.ts), so this cannot undo it.
-- 3. A PLAIN GOING HAS A FEED LINE. syncRsvpActivityPost writes an rsvp entry with an empty body
--    when there is no note, and event_posts_not_empty refused it, so "<Name> RSVP'd" never appeared.
--    The check now exempts kind = 'rsvp'; a comment must still carry words or an image.
--
-- Additive and idempotent. Requires 20270402020000 (the waitlist order). ROLLBACK: re-run
-- capture_guest_rsvp from 20270346063000_guest_rsvp_database_side_cap.sql; drop function
-- public.claim_guest_receipt(uuid); alter table public.event_rsvps drop column guest_receipt_at;
-- restore event_posts_not_empty from 20260613100000 (delete empty rsvp entries first).
-- lib/events/guest-rsvp-email.ts sends as before when claim_guest_receipt does not exist.

begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

-- ── 1. The receipt claim ─────────────────────────────────────────────────────────────────────────

alter table public.event_rsvps add column if not exists guest_receipt_at timestamptz;

comment on column public.event_rsvps.guest_receipt_at is
  'When the last guest receipt for this seat was claimed (claim_guest_receipt, 20270402020100). Cleared when a guest takes a given-back seat again.';

create or replace function public.claim_guest_receipt(p_rsvp_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_n integer;
begin
  -- The row lock serialises two submits; the second re-reads the stamp the first wrote and misses.
  update public.event_rsvps r
     set guest_receipt_at = now()
   where r.id = p_rsvp_id
     and r.guest_email is not null
     and (r.guest_receipt_at is null or r.guest_receipt_at < now() - interval '2 minutes');
  get diagnostics v_n = row_count;
  return v_n = 1;
end;
$$;

comment on function public.claim_guest_receipt(uuid) is
  'Service role only (20270402020100). True for the one caller that may mail this guest seat its receipt; false for a second call inside two minutes, so a double-tapped form sends one email and its seat link stays live.';

revoke execute on function public.claim_guest_receipt(uuid) from public, anon, authenticated;
grant execute on function public.claim_guest_receipt(uuid) to service_role;

-- ── 2. capture_guest_rsvp: a given-back seat can be taken again ──────────────────────────────────
-- Same body as 20270346063000 except the conflict branch.

create or replace function public.capture_guest_rsvp(
  p_event_id       uuid,
  p_email          text,
  p_name           text default null,
  p_ticket_type_id uuid default null
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email     text := lower(btrim(coalesce(p_email, '')));
  v_name      text := left(nullif(btrim(coalesce(p_name, '')), ''), 120);
  v_receipt   uuid := gen_random_uuid();
  v_event     record;
  v_zone      text;
  v_tz        text;
  v_starts    timestamptz;
  v_ends      timestamptz;
  v_closes_at timestamptz;
  v_win       jsonb;
  v_opens     timestamptz;
  v_closes    timestamptz;
  v_free_tier boolean := false;
  v_hour_cap  constant integer := 60;
  v_day_cap   constant integer := 300;
  v_hour      integer;
  v_day       integer;
begin
  if v_email = '' or length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return null;
  end if;

  select e.id, e.capacity, e.is_cancelled, e.starts_at, e.ends_at, e.visibility, e.join_mode,
         e.rsvp_requires_approval, e.time_zone, e.details, e.status, e.removed_at
    into v_event
    from public.events e
   where e.id = p_event_id;

  if v_event.id is not null then
    select t.name into v_zone
      from pg_timezone_names t
     where t.name = v_event.time_zone;
    v_tz := coalesce(v_zone, 'America/Los_Angeles');
    v_starts := (v_event.starts_at at time zone 'UTC') at time zone v_tz;

    if v_event.ends_at is not null then
      v_ends := (v_event.ends_at at time zone 'UTC') at time zone v_tz;
    end if;
    v_closes_at := greatest(coalesce(v_ends, v_starts), v_starts) + interval '4 hours';

    v_win := case
               when jsonb_typeof(coalesce(v_event.details, '{}'::jsonb) -> 'rsvpWindow') = 'object'
                 then v_event.details -> 'rsvpWindow'
               else '{}'::jsonb
             end;
    begin
      v_opens := case
                   when jsonb_typeof(v_win -> 'opensAt') = 'string' and (v_win ->> 'opensAt') <> ''
                     then ((v_win ->> 'opensAt')::timestamp) at time zone v_tz
                 end;
    exception when others then
      v_opens := null;
    end;
    begin
      v_closes := case
                    when jsonb_typeof(v_win -> 'closesAt') = 'string' and (v_win ->> 'closesAt') <> ''
                      then ((v_win ->> 'closesAt')::timestamp) at time zone v_tz
                  end;
    exception when others then
      v_closes := null;
    end;
    if v_opens is not null and v_closes is not null and v_closes <= v_opens then
      v_opens := null;
      v_closes := null;
    end if;

    if v_event.join_mode = 'tickets' and p_ticket_type_id is not null then
      select (t.active
              and t.pricing_mode = 'free'
              and not t.member_only
              and not t.space_members_only
              and t.space_tier_id is null
              and (t.quantity is null or t.sold < t.quantity))
        into v_free_tier
        from public.event_ticket_types t
       where t.id = p_ticket_type_id
         and t.event_id = v_event.id;
      v_free_tier := coalesce(v_free_tier, false);
    end if;
  end if;

  if v_event.id is null
     or v_event.is_cancelled
     or v_event.status is distinct from 'published'
     or v_event.removed_at is not null
     or now() >= v_closes_at
     or v_event.visibility not in ('public', 'unlisted')
     or (v_event.join_mode = 'tickets' and not v_free_tier)
     or (v_opens is not null and now() < v_opens)
     or (v_closes is not null and now() >= v_closes)
  then
    return v_receipt;
  end if;

  if not exists (
    select 1
      from public.event_rsvps r
     where r.event_id = p_event_id
       and r.guest_email is not null
       and lower(r.guest_email) = v_email
  ) then
    perform pg_advisory_xact_lock(hashtextextended('capture_guest_rsvp:' || p_event_id::text, 0));

    select count(*) filter (where r.created_at > now() - interval '1 hour'),
           count(*)
      into v_hour, v_day
      from public.event_rsvps r
     where r.event_id = p_event_id
       and r.guest_email is not null
       and r.from_ticket_id is null
       and r.created_at > now() - interval '24 hours';

    if v_hour >= v_hour_cap or v_day >= v_day_cap then
      raise log 'capture_guest_rsvp: guest cap reached for event % (% in the last hour, % in the last 24 hours)',
        p_event_id, v_hour, v_day;
      return v_receipt;
    end if;
  end if;

  insert into public.event_rsvps as r (event_id, guest_email, guest_name, status, approval_status)
  values (
    p_event_id,
    v_email,
    v_name,
    'going',
    case when v_event.rsvp_requires_approval then 'pending' else 'none' end
  )
  on conflict (event_id, lower(guest_email)) where guest_email is not null do update
    -- The stored name still wins (scan2 L7-5). A waitlisted or pending seat is still never moved.
    -- 20270402020100: a seat the guest gave back (not_going) is asked for again, on the same terms
    -- as a new one: going if there is room, the waitlist if not (capacity trigger), pending when
    -- the host approves each person. Its receipt stamp is cleared so the receipt goes out.
    set guest_name       = coalesce(r.guest_name, excluded.guest_name),
        status           = case when r.status = 'not_going' then 'going' else r.status end,
        approval_status  = case when r.status = 'not_going' then excluded.approval_status else r.approval_status end,
        plus_ones        = case when r.status = 'not_going' then 0 else r.plus_ones end,
        guest_receipt_at = case when r.status = 'not_going' then null else r.guest_receipt_at end;

  return v_receipt;
end;
$$;

comment on function public.capture_guest_rsvp(uuid, text, text, uuid) is
  'Anon door for a signed-out guest RSVP. Returns an opaque random uuid on every path except a malformed address (null), so it cannot answer "is this person going to this event". Refuses a draft, removed, cancelled, non-public or window-closed event with the same receipt, and refuses a ticketed event unless p_ticket_type_id names one of its active, ungated, unsold-out FREE tiers (LIVE-318). Stays open until four hours past the end (PROG-GD4). Carries its own rate cap (SCAN-1245). A resubmit fills in a missing guest_name and never replaces one, never moves a waitlisted or pending seat, and takes a seat the guest gave back (not_going) again on the same terms as a new one (20270402020100). Writes into event_rsvps so the capacity trigger and the host approval setting apply unchanged.';

revoke execute on function public.capture_guest_rsvp(uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.capture_guest_rsvp(uuid, text, text, uuid) to anon, authenticated;

-- ── 3. The RSVP feed line may be empty ───────────────────────────────────────────────────────────

alter table public.event_posts drop constraint if exists event_posts_not_empty;
alter table public.event_posts
  add constraint event_posts_not_empty
  check (length(trim(body)) > 0 or image_url is not null or kind = 'rsvp');

commit;
