-- space_plan_allocations: the purchased-allowance ledger (Path B pricing answers 1, 4 and 7).
--
-- WHAT IT IS. One row says "this Space bought this much of this meter, from this settled subscription,
-- from this moment until that one". It is the versioned, server-side Space subscription allocation that
-- answer 1 asks for. The planner (lib/apps/plan-preview.ts) only estimates. This table is the record of
-- what was actually paid for, and lib/pricing/space-allowance.ts (spaceAllowanceVerdict) is the one
-- place that reads it when deciding a cap.
--
-- TWO SOURCE KINDS.
--   mix    a meter quantity from a purchased plan mix (a Space plan priced on the planner's slider).
--   addon  a scoped standalone add-on grant (QR, Events, Bookings, OneSky client reports, Mindmap
--          expanded). It lifts one meter and never sets a plan label (answer 4).
--
-- THE HIGHER ALLOWANCE WINS, GRANTS NEVER STACK (answer 4). The reader takes the largest current
-- quantity for a meter and compares it with the plan's own cap. Two rows for one meter are never added
-- together, so a duplicate row can only ever be harmless.
--
-- HISTORY IS KEPT. A change never overwrites a quantity. apply_space_plan_allocation closes the row
-- that was current (effective_to, closed_at, closed_by_event_id) and inserts the next version. A row is
-- CURRENT at time t when effective_from <= t and (effective_to is null or effective_to > t). A
-- subscription set to cancel at the end of its term carries effective_to = the term end, so the
-- allowance lapses on its own at that moment even if no further event arrives.
--
-- A LAPSE STOPS GROWTH AND NOTHING ELSE (answer 7). Closing a row lowers the cap back to the plan's
-- own. Nothing here deletes or hides what a Space already made: the grandfather floor in
-- spaceAllowanceVerdict keeps every existing item, and only the next new one is refused.
--
-- REPLAYS AND ORDER. The Stripe event id is recorded on every row it writes (source_event_id) and on
-- every row it closes (closed_by_event_id). (source_event_id, feature_key) is unique, so a redelivered
-- webhook cannot write a second row even if two deliveries run at once. The function also refuses an
-- event older than the newest change it has already recorded for the Space. That is a second lock: the
-- first is the webhook's own watermark (claim_space_plan_event), which runs before this is reached.
--
-- ACCESS: service role only. The Stripe webhook writes it and the meter seam reads it, both on the
-- service client. RLS is on with no policy (scripts/rls-deny-all.txt) and both client roles are revoked
-- (scripts/table-grants.txt: internal). The function is revoked from public, anon and authenticated.
--
-- Also seeds the `plan_mix_enabled` switch OFF. Nothing sells a mix until an operator turns it on, and
-- billing_live must be on too (lib/billing/space-plan-mix-checkout.ts). ON CONFLICT DO NOTHING so a
-- value an operator has already set is never clobbered.
--
-- Additive and idempotent. A LOCAL PROPOSAL: applied to no real database by this change.
-- ROLLBACK: drop function public.apply_space_plan_allocation(uuid, text, text, timestamptz, jsonb,
--   timestamptz, timestamptz, timestamptz, text, text); drop table public.space_plan_allocations;
--   delete from public.platform_flags where key = 'plan_mix_enabled';

begin;

create table if not exists public.space_plan_allocations (
  id                      uuid primary key default gen_random_uuid(),
  space_id                uuid not null references public.spaces(id) on delete cascade,
  -- The SERVER meter key (space_qr, space_checkin_stations, mindmap_expanded, ...), never a planner key.
  feature_key             text not null check (char_length(feature_key) between 1 and 80),
  quantity                integer not null check (quantity >= 0),
  source_kind             text not null check (source_kind in ('mix', 'addon')),
  -- The settled Stripe subscription this allowance was bought on.
  stripe_subscription_id  text not null check (char_length(stripe_subscription_id) between 1 and 255),
  -- The event that wrote this row (a Stripe evt_ id, or the settle's own key when no event exists).
  source_event_id         text not null check (char_length(source_event_id) between 1 and 255),
  -- 1, 2, 3, ... per Space and meter. The newest version is not always the current one: read the dates.
  version                 integer not null check (version >= 1),
  effective_from          timestamptz not null,
  effective_to            timestamptz,
  -- The billing period the subscription was in when this version was written.
  period_start            timestamptz,
  period_end              timestamptz,
  billing_interval        text check (billing_interval is null or billing_interval in ('month', 'year')),
  -- The compact plan selection the quantities were recomputed from, kept for audit only.
  plan_code               text check (plan_code is null or char_length(plan_code) <= 500),
  -- When and by which event this row was closed. Null while it is current or only scheduled to end.
  closed_at               timestamptz,
  closed_by_event_id      text check (closed_by_event_id is null or char_length(closed_by_event_id) <= 255),
  created_at              timestamptz not null default now(),
  constraint space_plan_allocations_dates_ordered check (effective_to is null or effective_to >= effective_from)
);

comment on table public.space_plan_allocations is
  'Purchased-allowance ledger: what a Space bought of each meter, versioned, tied to the settled Stripe subscription and the event that wrote it. Service role only. Written by apply_space_plan_allocation from the Stripe webhook, read by lib/pricing/allocations.ts for spaceAllowanceVerdict.';

-- The FK, and the read the meter seam makes: one Space, one meter, newest first.
create index if not exists space_plan_allocations_space_feature_idx
  on public.space_plan_allocations (space_id, feature_key, effective_from desc);

-- A replayed event writes nothing twice, even when two deliveries race.
create unique index if not exists space_plan_allocations_source_event_uniq
  on public.space_plan_allocations (source_event_id, feature_key);

-- One version number per Space and meter.
create unique index if not exists space_plan_allocations_version_uniq
  on public.space_plan_allocations (space_id, feature_key, version);

-- At most one open-ended row per Space, meter and source kind.
create unique index if not exists space_plan_allocations_open_uniq
  on public.space_plan_allocations (space_id, feature_key, source_kind)
  where effective_to is null;

-- Find every row a subscription wrote (support and audit).
create index if not exists space_plan_allocations_subscription_idx
  on public.space_plan_allocations (stripe_subscription_id);

alter table public.space_plan_allocations enable row level security;

-- Supabase's default privileges grant anon and authenticated on every new table, and revoking from
-- public does not remove them (ADR-959). Service role only.
revoke all on table public.space_plan_allocations from anon, authenticated;

-- ── The one writer ───────────────────────────────────────────────────────────────────────────────────
-- Set this subscription's allocation for a Space to `_rows`, superseding what was current.
--
--   _rows      [{"feature_key": "...", "quantity": 51, "source_kind": "mix"}, ...]. An empty array means
--              the subscription grants nothing now (cancelled or lapsed): its current rows are closed.
--   _event_at  when the driving event happened. New rows start then, closed rows end then.
--   _close_at  set when the subscription is due to end (cancel at term end): new rows carry it as
--              effective_to, so the allowance stops at the end of the paid term.
--
-- Returns {"status": "applied" | "unchanged" | "replayed" | "stale", "written": n, "closed": n}.
--   replayed   this event id already wrote or closed a row. Nothing is written.
--   stale      the event is older than the newest change already recorded for the Space. Nothing is written.
--   unchanged  the current rows already match. Nothing is written.
--
-- WHICH ROWS IT MAY CLOSE: this subscription's own current rows, and any other current row for a
-- (meter, source kind) the new rows replace. A late event from an old subscription can therefore never
-- close what a newer subscription bought for a different meter.
create or replace function public.apply_space_plan_allocation(
  _space_id uuid,
  _subscription_id text,
  _event_id text,
  _event_at timestamptz,
  _rows jsonb default '[]'::jsonb,
  _close_at timestamptz default null,
  _period_start timestamptz default null,
  _period_end timestamptz default null,
  _billing_interval text default null,
  _plan_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _mark timestamptz;
  _target jsonb;
  _closed integer := 0;
  _written integer := 0;
begin
  if _space_id is null or coalesce(_subscription_id, '') = '' or coalesce(_event_id, '') = '' or _event_at is null then
    raise exception 'apply_space_plan_allocation: space, subscription, event id and event time are required'
      using errcode = '22023';
  end if;
  if _rows is null or jsonb_typeof(_rows) <> 'array' then
    raise exception 'apply_space_plan_allocation: _rows must be a JSON array' using errcode = '22023';
  end if;

  -- One writer per Space at a time. Two deliveries of one event, or two events for one Space, queue here.
  perform pg_advisory_xact_lock(hashtextextended('space_plan_allocations:' || _space_id::text, 0));

  -- A term that has already ended grants nothing.
  if _close_at is not null and _close_at <= _event_at then
    _rows := '[]'::jsonb;
  end if;

  if exists (
    select 1 from public.space_plan_allocations
     where source_event_id = _event_id or closed_by_event_id = _event_id
  ) then
    return jsonb_build_object('status', 'replayed', 'written', 0, 'closed', 0);
  end if;

  select greatest(max(effective_from), max(closed_at))
    into _mark
    from public.space_plan_allocations
   where space_id = _space_id;
  if _mark is not null and _event_at < _mark then
    return jsonb_build_object('status', 'stale', 'written', 0, 'closed', 0);
  end if;

  -- The target, one row per (meter, source kind). A duplicate in the input never stacks: the larger wins.
  select coalesce(jsonb_agg(jsonb_build_object(
           'feature_key', g.feature_key, 'source_kind', g.source_kind, 'quantity', g.quantity)), '[]'::jsonb)
    into _target
    from (
      select r.feature_key, r.source_kind, max(r.quantity)::integer as quantity
        from jsonb_to_recordset(_rows) as r(feature_key text, quantity integer, source_kind text)
       group by r.feature_key, r.source_kind
    ) g;

  -- Close what was current and is no longer exactly right.
  with closed as (
    update public.space_plan_allocations a
       set effective_to = _event_at,
           closed_at = _event_at,
           closed_by_event_id = _event_id
     where a.space_id = _space_id
       and (a.effective_to is null or a.effective_to > _event_at)
       and (
         a.stripe_subscription_id = _subscription_id
         or exists (
           select 1 from jsonb_to_recordset(_target) as t(feature_key text, source_kind text, quantity integer)
            where t.feature_key = a.feature_key and t.source_kind = a.source_kind
         )
       )
       and not exists (
         select 1 from jsonb_to_recordset(_target) as t(feature_key text, source_kind text, quantity integer)
          where t.feature_key = a.feature_key
            and t.source_kind = a.source_kind
            and t.quantity = a.quantity
            and a.stripe_subscription_id = _subscription_id
            and a.effective_to is not distinct from _close_at
            and a.period_start is not distinct from _period_start
            and a.period_end is not distinct from _period_end
            and a.billing_interval is not distinct from _billing_interval
       )
    returning 1
  )
  select count(*) into _closed from closed;

  -- Write the next version of every target row that has no current row left.
  with written as (
    insert into public.space_plan_allocations (
      space_id, feature_key, quantity, source_kind, stripe_subscription_id, source_event_id, version,
      effective_from, effective_to, period_start, period_end, billing_interval, plan_code
    )
    select _space_id, t.feature_key, t.quantity, t.source_kind, _subscription_id, _event_id,
           coalesce((
             select max(p.version) from public.space_plan_allocations p
              where p.space_id = _space_id and p.feature_key = t.feature_key
           ), 0) + row_number() over (partition by t.feature_key order by t.source_kind),
           _event_at, _close_at, _period_start, _period_end, _billing_interval, _plan_code
      from jsonb_to_recordset(_target) as t(feature_key text, source_kind text, quantity integer)
     where not exists (
       select 1 from public.space_plan_allocations a
        where a.space_id = _space_id
          and a.feature_key = t.feature_key
          and a.source_kind = t.source_kind
          and (a.effective_to is null or a.effective_to > _event_at)
     )
    returning 1
  )
  select count(*) into _written from written;

  return jsonb_build_object(
    'status', case when _closed = 0 and _written = 0 then 'unchanged' else 'applied' end,
    'written', _written,
    'closed', _closed
  );
end;
$$;

comment on function public.apply_space_plan_allocation(uuid, text, text, timestamptz, jsonb, timestamptz, timestamptz, timestamptz, text, text) is
  'Set a Space subscription''s purchased allowances to the given rows: close the rows that were current, insert the next version, keep history. Keyed by the Stripe event id so a replay writes nothing, and refuses an event older than the newest recorded change. Service-role only.';

revoke execute on function public.apply_space_plan_allocation(uuid, text, text, timestamptz, jsonb, timestamptz, timestamptz, timestamptz, text, text) from public, anon, authenticated;
grant execute on function public.apply_space_plan_allocation(uuid, text, text, timestamptz, jsonb, timestamptz, timestamptz, timestamptz, text, text) to service_role;

-- ── The sell switch (inert seed) ─────────────────────────────────────────────────────────────────────
insert into public.platform_flags (key, value)
values ('plan_mix_enabled', false)
on conflict (key) do nothing;

commit;
