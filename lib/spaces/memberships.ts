// MEMBERSHIPS for the Business role (ENTITY-SPACES-SYSTEM §2.5 "Memberships"). The library plus
// server actions behind the membership surfaces, the Business analog of lib/spaces/booking.ts:
//   space_membership_tiers: the tiers an owner publishes (name, price shown, interval, benefits).
//   space_memberships:      a member's membership in one of those tiers.
//
// ONE TIER, TWO CADENCES (ADR-1374). price_cents is the MONTHLY price; annual_price_cents is the
// OPTIONAL yearly alternative for the SAME tier, and null means monthly only. Before it, a yearly
// plan had to be published as a SECOND tier, which is why one Space's join surface stacked seven
// cards for four memberships. space_memberships.billing_interval records which cadence the member
// bought, because tier_id alone can no longer say. The arithmetic and the labels are pure and live
// in lib/spaces/membership-pricing.ts, which the client surfaces import at runtime.
// Backed by the service-role admin client (the tables are in the generated DB types, so access is
// typed; mirrors lib/spaces/booking.ts). The server is the authority for "which
// space" and "what may this caller do here" (P5): every write re-checks authorization; reads
// fail-safe (empty/null) and writes fail-closed on a permission miss.
//
// MONEY IS LIVE HERE, and this module is the FREE HALF of it. price_cents + interval are real: a paid
// tier is bought through startSpaceMembershipCheckout -> createSpaceMembershipCheckout (a Stripe
// Connect subscription whose application fee is the Space plan's take rate), and the webhook writes
// space_memberships.stripe_subscription_id + payment_status back onto the row (lib/billing/
// space-membership-checkout.ts, lib/billing/space-subscriptions.ts, ADR-363).
//
// What still lives in THIS file is the no-charge path and the lifecycle around it:
//   - joinTier RECORDS a membership without taking a payment. It is the path for a free tier, and the
//     fallback the join card uses when checkout cannot start (billing off, the tier is free, or the
//     Space owner is not payout ready), so a member is never left at a broken button.
//   - cancelMembership cancels the Stripe subscription BEFORE it flips the row, so a paid cancel stops
//     the money as well as the access (ADR-859).
//   - setMembershipTiers sits on the free floor (LIVE-410 / ADR-1415): publishing a tier is not a
//     paid capability. Checkout still refuses when Connect is not payout-ready.
// Member-only Journey gating is LIVE-427. Showing a past_due Space membership is LIVE-429.
// Access still ignores payment_status (ADR-1092 / ADR-1478): pending is the free-join default.
//
// SHAPE: the PURE helpers (tier normalization + validation) have no Supabase/Next imports, so they
// are fully unit-testable (lib/spaces/memberships.test.ts). The IO (the admin-client reads/writes)
// is a thin layer below them, and the ACTION IMPLEMENTATIONS are plain async functions here. This
// module has NO 'use server' directive (so it can ALSO export the pure helpers the test needs and
// the types the surfaces import). The thin 'use server' wrappers the CLIENT components call live in
// lib/spaces/memberships-actions.ts (a server-action module must export only async functions, so the
// pure helpers cannot live there). SERVER components import the read actions straight from here.

import { cache } from 'react'
import { createAdminClient } from '@/lib/supabase/admin'
import { getMyProfileId, getCallerProfile } from '@/lib/auth'
import { getSpaceById } from '@/lib/spaces/store'
import { grantsSpaceBenefit } from './membership-benefit-status'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { isJanitor } from '@/lib/core/roles'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { fireSpaceTrigger } from '@/lib/spaces/drip-enroll'
import { ensureSpaceMemberContact } from '@/lib/crm/lead-capture'
import { recordSpaceMemberActivity } from '@/lib/crm/interactions'
import { syncTierCircleAccess } from '@/lib/spaces/tier-circle'
import { stripe } from '@/lib/billing/stripe'
import { membershipTierPriceError } from '@/lib/billing/membership-tier-price'
import { resolveBillingInterval, type BillingInterval } from '@/lib/spaces/membership-pricing'
import { billingLive } from '@/lib/pricing/settings'
import {
  isPastDueSpaceMembership,
  type PastDueSpaceMembership,
} from '@/lib/spaces/membership-dunning'
import { resolveSharedMembership } from '@/lib/collective/shared-membership'
import { readInBatches } from '@/lib/supabase/read-in-batches'
import { takenPlaces } from '@/lib/spaces/membership-places'
import { notifyMembershipChange } from '@/lib/notifications/membership-notice'

// ── Types ─────────────────────────────────────────────────────────────────────────────────────

/** A membership's billing cadence. Real: it is the interval the Stripe subscription is created on for
 *  a paid tier, and the cadence shown on the join card for a free one. */
export type MembershipInterval = 'month' | 'year' | 'once'

/** One membership tier as the app consumes it (camelCased). priceCents + interval are the real price:
 *  a tier priced above zero is joined through Stripe Checkout, a zero-priced one through the free
 *  joinTier path below. benefits is a list of plain strings the join card renders. */
export interface MembershipTier {
  /** The tier id (absent for a not-yet-saved draft from the editor). */
  id?: string
  name: string
  /** The MONTHLY price in cents (0 = free). Unchanged by ADR-1374. */
  priceCents: number
  interval: MembershipInterval
  /** The OPTIONAL yearly price for this SAME tier, in cents; null = this tier is monthly only
   *  (ADR-1374). Never a second tier: one tier, two cadences, one toggle on the join surface. */
  annualPriceCents: number | null
  description: string | null
  benefits: string[]
  /** Max ACTIVE members (ADR-824); null = unlimited. */
  capacity: number | null
  /** When true, a FULL tier takes waitlist joins instead of closing (ADR-824). */
  waitlist: boolean
  sort: number
  isActive: boolean
}

/** One of the owner's members (the owner-only list). Carries the member id + display name plus the
 *  tier they joined and when, so the owner sees who is a member. Includes WAITLIST rows (ADR-824)
 *  so the owner can promote as spots open — `status` says which is which. */
export interface SpaceMembership {
  id: string
  spaceId: string
  memberProfileId: string
  memberName: string
  tierId: string
  tierName: string
  status: 'active' | 'waitlist'
  startedAt: string
  /** Stripe recovery state. Display only. pending is the free-join default (LIVE-429). */
  paymentStatus: string | null
}

/** The viewer's OWN open membership (or null), for the join surface to show their current tier.
 *  `status` distinguishes a live membership from a waitlist spot (ADR-824). */
export interface MyMembership {
  id: string
  tierId: string
  tierName: string
  status: 'active' | 'waitlist'
  startedAt: string
  /** Stripe recovery state. Display only. pending is the free-join default (LIVE-429). */
  paymentStatus: string | null
  /** `own`: the viewer's row in THIS Space. `collective`: no own row, but an active membership in
   *  the Collective this Space is a member Space of counts here (LIVE-767). Read-time only. */
  source: 'own' | 'collective'
  /** Set when `source` is `collective`: the Collective the membership was bought in. The join
   *  surface names it and sends a cancel there, never at a row this Space does not own. */
  via: { spaceId: string; spaceSlug: string; spaceName: string } | null
}

// Hard caps so a malformed/hostile tier set can never write an unbounded number of rows.
const MAX_TIERS = 24
const MAX_BENEFITS = 20
const MAX_NAME_LEN = 80
const MAX_DESCRIPTION_LEN = 500
const MAX_BENEFIT_LEN = 120
// A generous upper bound on a displayed price (in cents) so a typo cannot store an absurd value.
const MAX_PRICE_CENTS = 100_000_000

const INTERVALS: readonly MembershipInterval[] = ['month', 'year', 'once']

// ── PURE: tier normalization + validation (no IO, fully testable) ───────────────────────────────

/** Coerce a raw value to a clean array of benefit strings: trims each, drops empties, caps the
 *  count + each length. Anything non-array (or non-string entries) is dropped. Pure + fail-closed. */
export function normalizeBenefits(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const trimmed = item.trim().slice(0, MAX_BENEFIT_LEN)
    if (trimmed) out.push(trimmed)
    if (out.length >= MAX_BENEFITS) break
  }
  return out
}

/** Clamp a raw price to a non-negative integer number of cents within [0, MAX_PRICE_CENTS]. A
 *  non-finite / negative / NaN value floors to 0. Pure. */
function normalizePriceCents(raw: unknown): number {
  const n = Math.round(Number(raw))
  if (!Number.isFinite(n) || n < 0) return 0
  return Math.min(n, MAX_PRICE_CENTS)
}

/** Coerce a raw tier-ish value to a clean MembershipTier, or null if it cannot be made valid. A
 *  tier MUST have a non-empty name; everything else defaults sensibly (price 0, interval 'month',
 *  active true). Fail-closed: a nameless / malformed tier is DROPPED, never trusted. The `id` is
 *  preserved only when it is a non-empty string (a draft has none). Pure. */
export function normalizeTier(raw: {
  id?: unknown
  name?: unknown
  priceCents?: unknown
  annualPriceCents?: unknown
  interval?: unknown
  description?: unknown
  benefits?: unknown
  capacity?: unknown
  waitlist?: unknown
  sort?: unknown
  isActive?: unknown
}): MembershipTier | null {
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, MAX_NAME_LEN) : ''
  if (!name) return null

  const interval: MembershipInterval = INTERVALS.includes(raw.interval as MembershipInterval)
    ? (raw.interval as MembershipInterval)
    : 'month'

  const description =
    typeof raw.description === 'string' && raw.description.trim()
      ? raw.description.trim().slice(0, MAX_DESCRIPTION_LEN)
      : null

  const sortNum = Number(raw.sort)
  const sort = Number.isFinite(sortNum) ? Math.max(0, Math.min(32767, Math.round(sortNum))) : 0

  // Capacity (ADR-824): a non-negative integer, or null for unlimited. Malformed/negative → null
  // (fail-open to unlimited, matching the DB default — never to an accidental 0-member lockout).
  const capNum = Math.round(Number(raw.capacity))
  const capacity =
    raw.capacity != null && Number.isFinite(capNum) && capNum >= 0
      ? Math.min(capNum, 1_000_000)
      : null

  // THE YEARLY PRICE (ADR-1374): optional, and 0 is NOT an offer. A tier with no yearly figure, a
  // malformed one, or a literal zero all normalize to null, which is the single state the join card
  // reads as "monthly only". A FREE tier never carries one either: there is nothing to bill yearly,
  // and a free tier that showed a yearly price under the toggle would be a contradiction.
  const monthlyCents = normalizePriceCents(raw.priceCents)
  const annualRaw = raw.annualPriceCents == null ? 0 : normalizePriceCents(raw.annualPriceCents)
  const annualPriceCents = monthlyCents > 0 && annualRaw > 0 ? annualRaw : null

  const tier: MembershipTier = {
    name,
    priceCents: monthlyCents,
    interval,
    annualPriceCents,
    description,
    benefits: normalizeBenefits(raw.benefits),
    capacity,
    waitlist: raw.waitlist === true,
    sort,
    // Default-active: only an explicit `false` turns a tier off.
    isActive: raw.isActive !== false,
  }
  if (typeof raw.id === 'string' && raw.id.trim()) tier.id = raw.id.trim()
  return tier
}

/** The write plan for a tier save (ADR-824 upsert-by-id): which incoming tiers UPDATE an existing
 *  row (id preserved — event-access gates and memberships keep pointing at it), which INSERT, and
 *  which existing rows DELETE. An incoming id that isn't a current row of this Space is treated as
 *  an insert (id dropped), so a stale/cross-space id can never hijack a row. Pure; tested. */
export function planTierSetOps(
  existingIds: string[],
  tiers: MembershipTier[],
): {
  updates: (MembershipTier & { id: string })[]
  inserts: MembershipTier[]
  deleteIds: string[]
} {
  const existing = new Set(existingIds)
  const updates: (MembershipTier & { id: string })[] = []
  const inserts: MembershipTier[] = []
  const kept = new Set<string>()
  for (const t of tiers) {
    if (t.id && existing.has(t.id) && !kept.has(t.id)) {
      kept.add(t.id)
      updates.push({ ...t, id: t.id })
    } else {
      const { id: _dropped, ...rest } = t
      inserts.push(rest)
    }
  }
  return { updates, inserts, deleteIds: existingIds.filter((id) => !kept.has(id)) }
}

/** Normalize + drop invalid tiers from a raw list, capping the count and re-numbering `sort` to the
 *  list order so the saved order is stable. Pure: the upsert action and the test share it. */
export function normalizeTierSet(raw: unknown): MembershipTier[] {
  const list = Array.isArray(raw) ? raw.slice(0, MAX_TIERS) : []
  // Number `sort` by OUTPUT position (after dropping invalid tiers), so the saved order is dense
  // and stable even when an invalid tier was skipped.
  return list
    .flatMap((t) => {
      const n = normalizeTier((t ?? {}) as Record<string, unknown>)
      return n ? [n] : []
    })
    .map((t, i) => ({ ...t, sort: i }))
}

// ── IO: the typed admin-client seams ────────────────────────────────────────────────────────────

type TierRow = {
  id: string
  space_id: string
  name: string
  price_cents: number
  /** ADR-1374; optional in the type because a row read before the migration lands has no column. */
  annual_price_cents?: number | null
  interval: string
  description: string | null
  benefits: unknown
  capacity: number | null
  waitlist: boolean
  sort: number
  is_active: boolean
}
type MembershipRow = {
  id: string
  space_id: string
  member_profile_id: string
  tier_id: string
  status: string
  started_at: string
  payment_status?: string | null
}

function tiersTable() {
  return createAdminClient().from('space_membership_tiers')
}
function membershipsTable() {
  return createAdminClient().from('space_memberships')
}

/** The same two tables reached LOOSE, for the two columns ADR-1374 adds. `annual_price_cents` and
 *  `billing_interval` are newer than lib/database.types.ts (the migration applies at merge, the
 *  standing ADR-246 seam), so a typed write payload rejects them at compile time. The handles are
 *  deliberately narrow: exactly the chains used below, nothing wider, so the rest of this module
 *  keeps its generated types. Retire both once the types are regenerated. */
function looseTiersTable() {
  return createAdminClient().from('space_membership_tiers') as unknown as {
    update: (v: Record<string, unknown>) => {
      eq: (c: string, v: string) => {
        eq: (c: string, v: string) => Promise<{ error: { message?: string } | null }>
      }
    }
    insert: (rows: Record<string, unknown>[]) => Promise<{ error: { message?: string } | null }>
  }
}
function looseMembershipsTable() {
  return createAdminClient().from('space_memberships') as unknown as {
    insert: (rows: Record<string, unknown>[]) => {
      select: (cols: string) => {
        maybeSingle: () => Promise<{
          data: { id?: string } | null
          error: { message?: string } | null
        }>
      }
    }
  }
}

const TIER_COLS =
  'id, space_id, name, price_cents, annual_price_cents, interval, description, benefits, capacity, waitlist, sort, is_active'
const MEMBERSHIP_COLS = 'id, space_id, member_profile_id, tier_id, status, started_at, payment_status'

/** Map a DB tier row to the app's MembershipTier (benefits re-normalized; a malformed row's name is
 *  trusted as-is since it was validated on write). */
function mapTierRow(r: TierRow): MembershipTier {
  const interval: MembershipInterval = INTERVALS.includes(r.interval as MembershipInterval)
    ? (r.interval as MembershipInterval)
    : 'month'
  // The yearly price re-normalizes on READ as well as on write (ADR-1374): a row written before the
  // column existed has no field at all, and a 0 left by an older write is not an offer.
  const annual =
    typeof r.annual_price_cents === 'number' && r.annual_price_cents > 0 ? r.annual_price_cents : null
  const priceCents = typeof r.price_cents === 'number' ? r.price_cents : 0
  return {
    id: r.id,
    name: r.name,
    priceCents,
    interval,
    annualPriceCents: priceCents > 0 ? annual : null,
    description: r.description ?? null,
    benefits: normalizeBenefits(r.benefits),
    capacity: typeof r.capacity === 'number' && r.capacity >= 0 ? r.capacity : null,
    waitlist: r.waitlist === true,
    sort: typeof r.sort === 'number' ? r.sort : 0,
    isActive: r.is_active !== false,
  }
}

/** Read a Space's tiers (service-role; FAIL-SAFE to []), sorted by sort then name. `activeOnly`
 *  filters to live tiers (the member surface); the editor reads all. */
const readTiers = cache(async (spaceId: string, activeOnly: boolean): Promise<MembershipTier[]> => {
  try {
    const { data, error } = await tiersTable()
      .select(TIER_COLS)
      .eq('space_id', spaceId)
      .order('sort', { ascending: true })
    if (error || !data) return []
    // annual_price_cents is newer than lib/database.types.ts (ADR-246 seam; the migration applies at
    // merge), so the selected rows are narrowed to the local TierRow rather than the generated one.
    const all = data as unknown as TierRow[]
    const rows = activeOnly ? all.filter((r) => r.is_active !== false) : all
    return rows.map(mapTierRow)
  } catch {
    return []
  }
})

/** Read a Space's OPEN memberships — active + waitlist (service-role; FAIL-SAFE to []). */
// PostgREST caps every response at max_rows (1000, supabase/config.toml), so the open-membership read pages
// with .range() until a short page: a Space past 1000 members still counts (capacity) and lists them all.
// The ceiling only bounds a runaway read.
const MEMBERSHIP_PAGE = 1000
const MEMBERSHIP_MAX = 50_000

async function readOpenMemberships(spaceId: string): Promise<MembershipRow[]> {
  try {
    const out: MembershipRow[] = []
    for (let from = 0; from < MEMBERSHIP_MAX; from += MEMBERSHIP_PAGE) {
      const { data, error } = await membershipsTable()
        .select(MEMBERSHIP_COLS)
        .eq('space_id', spaceId)
        .in('status', ['active', 'waitlist'])
        .order('started_at', { ascending: false })
        .order('id')
        .range(from, from + MEMBERSHIP_PAGE - 1)
      if (error || !data) return []
      out.push(...data.filter((row) => grantsSpaceBenefit(row.status) || row.status === 'waitlist'))
      if (data.length < MEMBERSHIP_PAGE) break
    }
    return out
  } catch {
    return []
  }
}

/** The viewer's OPEN membership row (active or waitlist) for a Space, or null (service-role;
 *  FAIL-SAFE to null). The one-open unique index guarantees at most one row. */
async function readMyOpenMembership(
  spaceId: string,
  profileId: string,
): Promise<MembershipRow | null> {
  try {
    const { data, error } = await membershipsTable()
      .select(MEMBERSHIP_COLS)
      .eq('space_id', spaceId)
      .eq('member_profile_id', profileId)
      .in('status', ['active', 'waitlist'])
      .maybeSingle()
    return !error && data && (grantsSpaceBenefit(data.status) || data.status === 'waitlist') ? data : null
  } catch {
    return null
  }
}

/** Count ACTIVE members per tier for a Space (service-role; FAIL-SAFE to an empty map). Drives the
 *  capacity check in joinTier and the spots-left display on the join surface (ADR-824). */
export async function countActiveMembersByTier(spaceId: string): Promise<Map<string, number>> {
  const out = new Map<string, number>()
  const rows = await readOpenMemberships(spaceId)
  for (const r of rows) {
    if (r.status !== 'active') continue
    out.set(r.tier_id, (out.get(r.tier_id) ?? 0) + 1)
  }
  return out
}

/** Whether every place on a tier is taken, counting paid website guests and places offered to people waiting. Falls
 *  back to the plain active count when those cannot be read. */
async function tierIsFull(spaceId: string, tierId: string, capacity: number): Promise<boolean> {
  const taken = (await takenPlaces(spaceId, tierId)) ?? (await countActiveMembersByTier(spaceId)).get(tierId) ?? 0
  return taken >= capacity
}

const isPaidTier = (tier: MembershipTier) => tier.priceCents > 0 || (tier.annualPriceCents ?? 0) > 0

/** What the roster shows for someone whose name could not be read, so a failed read never passes for a member with no
 *  name set. */
export const NAME_NOT_LOADED = 'Name not loaded'

/** Read display names for a set of profile ids, in batches (service-role). Someone with no name reads 'A member'; one
 *  whose batch failed reads NAME_NOT_LOADED, and the rest of the roster still has its names. */
async function readMemberNames(ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const { rows, failed } = await readInBatches(ids, (batch) =>
    createAdminClient().from('profiles').select('id, display_name').in('id', batch),
  )
  for (const p of rows) out.set(p.id, p.display_name?.trim() || 'A member')
  for (const id of failed) out.set(id, NAME_NOT_LOADED)
  return out
}

// ── PUBLIC SERVER ACTIONS (all gated / validated server-side) ──────────────────────────────────

/**
 * Save a Space's membership tiers as an UPSERT-BY-ID (ADR-824; replaces the v1 delete-and-reinsert).
 * Gated on canEditProfile (owner / admin / editor). Validates + normalizes every tier (a nameless /
 * malformed one is dropped, sort re-numbered to list order); an EMPTY list clears all tiers (a valid
 * "no memberships" state). A tier that carries its existing id is UPDATED IN PLACE, so everything
 * that references it — memberships' tier_id, members-only event tickets (event_ticket_types
 * .space_tier_id, ADR-823) — keeps pointing at the same row across edits. Only genuinely removed
 * tiers are deleted (their event gates degrade to any-member via ON DELETE SET NULL, and
 * listSpaceMemberships falls back to a generic tier name for their memberships).
 * Returns ActionResult. Fail-closed on permission.
 */
export async function setMembershipTiers(
  spaceId: string,
  tiers: MembershipTier[],
): Promise<ActionResult> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to set your membership tiers.')

  const space = await getSpaceById(spaceId)
  if (!space) return fail('Space not found.')

  const caps = await getSpaceCapabilities(space, profileId, { freshMembership: true })
  if (!caps.canEditProfile)
    return fail('You do not have permission to set membership tiers for this space.')
  // PER-SPACE FUNCTION GATE (per-space-roles Phase 2, defense in depth) — see lib/spaces/booking.ts.
  if (!spaceFunctionAccess(space, 'memberships', caps.role))
    return fail('Memberships is not turned on for this space, or your role cannot use it.')

  // 🔴 THE PLAN CHECK (ADR-1709, LIVE-753, superseding ADR-1415 / LIVE-410). A PAID tier is money,
  // and only a Space on Business or above takes money: the write asks the payments gate
  // (space_payments plus the space_memberships floor, both at Business) through
  // lib/pricing/payments-gate.ts, which reads operator overrides and does NOT wait for the grace
  // window. A FREE-TO-JOIN tier is never asked: the free Space keeps its one free tier (metered by
  // space_membership_tiers). The refusal is the upgrade moment's sentence, so the settings form turns
  // it into the panel (LIVE-758) with the host's draft intact.
  //
  // Active members stay unmetered: telling a Space its eleventh supporter cannot join punishes the
  // customer for succeeding at the one thing we asked them to do.
  //
  // SETTING NO TIERS, OR ONLY FREE ONES, IS ALWAYS ALLOWED. A Space whose plan lapses must be able to
  // make its tiers free or clear them, and refusing that would trap it with a paid program it cannot
  // turn off.
  if (tiers.some((t) => (t.priceCents ?? 0) > 0 || (t.annualPriceCents ?? 0) > 0)) {
    const { spacePaymentsVerdict } = await import('@/lib/pricing/payments-gate')
    const payments = await spacePaymentsVerdict(spaceId, { plan: space.plan ?? null, also: 'space_memberships' })
    if (!payments.ok) return fail(payments.refusal.message)
  }

  // THE PRICE FLOOR (SCAN-854, LIVE-223). A paid tier under the floor is mostly card fee and only switches
  // Crew on, so it is refused with the floor's own sentence. Free stays free; an absent price is free.
  for (const t of tiers) {
    const priceError =
      membershipTierPriceError(t.priceCents ?? 0) ??
      ((t.annualPriceCents ?? 0) > 0 ? membershipTierPriceError(t.annualPriceCents) : null)
    if (priceError) return fail(priceError)
  }

  // Normalize + drop anything invalid. An empty result is a valid "no tiers" state.
  const clean = normalizeTierSet(tiers)

  // The tier COUNT meter (space_membership_tiers, LIVE-749). Only a set that GROWS asks; editing or
  // removing tiers always saves, and a Space already over the number keeps every tier it has.
  {
    const { checkMembershipTierMeter } = await import('@/lib/spaces/counted-meters')
    const meter = await checkMembershipTierMeter(spaceId, clean.length)
    if (!meter.ok) return fail(meter.error)
  }

  // annual_price_cents is newer than the generated DB types (ADR-246 seam), so the payload is built
  // loose and the typed chain takes it through one narrow cast at each call site below.
  const toRow = (t: MembershipTier): Record<string, unknown> => ({
    name: t.name,
    price_cents: t.priceCents,
    annual_price_cents: t.annualPriceCents,
    interval: t.interval,
    description: t.description,
    benefits: t.benefits,
    capacity: t.capacity,
    waitlist: t.waitlist,
    sort: t.sort,
    is_active: t.isActive,
  })

  try {
    const { data: existing, error: readErr } = await tiersTable()
      .select('id')
      .eq('space_id', spaceId)
    if (readErr) return fail('Could not save your tiers. Try again.')

    const plan = planTierSetOps((existing ?? []).map((r) => r.id), clean)

    for (const t of plan.updates) {
      const upd = await looseTiersTable().update(toRow(t)).eq('id', t.id).eq('space_id', spaceId)
      if (upd.error) return fail('Could not save your tiers. Try again.')
    }
    if (plan.inserts.length > 0) {
      const { error } = await looseTiersTable().insert(
        plan.inserts.map((t) => ({ space_id: spaceId, ...toRow(t) })),
      )
      if (error) return fail('Could not save your tiers. Try again.')
    }
    if (plan.deleteIds.length > 0) {
      const del = await tiersTable().delete().eq('space_id', spaceId).in('id', plan.deleteIds)
      if (del.error) return fail('Could not save your tiers. Try again.')
    }
  } catch {
    return fail('Could not save your tiers. Try again.')
  }
  return ok()
}

/** A Space's ACTIVE tiers, for the member join surface (any caller; the server component reads this
 *  so tiers are public-readable). Sorted by sort. FAIL-SAFE to []. */
export async function listMembershipTiers(spaceId: string): Promise<MembershipTier[]> {
  try {
    return await readTiers(spaceId, true)
  } catch {
    return []
  }
}

/** Whether this Space publishes at least one ACTIVE tier — the honest-empty half of the Memberships
 *  tab gate (lib/spaces/memberships-tab.ts) and of the sitemap's own rule.
 *
 *  It deliberately goes through the SAME `readTiers` the join surface renders from rather than
 *  running its own `count(*)`, so the tab and the page can never disagree about whether there is
 *  anything behind the door. `readTiers` is request-cached, so the nav gate and the page body that
 *  follows it share one round trip. FAIL-SAFE to false. */
export async function spaceHasActiveMembershipTiers(spaceId: string): Promise<boolean> {
  return (await listMembershipTiers(spaceId)).length > 0
}

/** A Space's ALL tiers as the editor reads them back (service-role; FAIL-SAFE to []). Gated on
 *  canManage (owner/admin/editor) OR a platform janitor previewing as staff; WRITES stay on
 *  canEditProfile. */
export async function listAllMembershipTiers(spaceId: string): Promise<MembershipTier[]> {
  const caller = await getCallerProfile()
  const space = await getSpaceById(spaceId)
  if (!space) return []
  const caps = await getSpaceCapabilities(space, caller?.id ?? null, { freshMembership: true })
  if (!caps.canEditProfile && !isJanitor(caller?.webRole)) return []
  return readTiers(spaceId, false)
}

/** The viewer's own active membership for a Space, or null (any authenticated caller; FAIL-SAFE to
 *  null). The join surface reads this to show "you are a member of <tier>" + a Cancel.
 *
 *  SHARED MEMBERSHIP (LIVE-767): with no open row of their own, a viewer who holds an active
 *  membership in the Collective this Space is a member Space of is a member here too, labelled
 *  `source: 'collective'`. Every consumer of this reader (the Space front door, the people page, the
 *  member directory, the join surface) honours it without a second read. */
export async function getMyMembership(spaceId: string): Promise<MyMembership | null> {
  const profileId = await getMyProfileId()
  if (!profileId) return null
  return getMembershipOf(spaceId, profileId)
}

/**
 * The same read for a NAMED person. getMyMembership is this with the signed-in person, and is what
 * a request should call. Use this form only where the profile id comes from the server's own records
 * (a scheduled job, or a reader handed the member it reads for); never pass an id from a request.
 * FAIL-SAFE to null.
 */
export async function getMembershipOf(spaceId: string, profileId: string): Promise<MyMembership | null> {
  if (!spaceId || !profileId) return null
  try {
    const row = await readMyOpenMembership(spaceId, profileId)
    if (!row) {
      const shared = await resolveSharedMembership(spaceId, profileId)
      if (!shared) return null
      return {
        id: shared.id,
        tierId: shared.tierId,
        tierName: shared.tierName,
        status: 'active',
        startedAt: shared.startedAt,
        paymentStatus: shared.paymentStatus,
        source: 'collective',
        via: shared.via,
      }
    }
    const tiers = await readTiers(spaceId, false)
    const tier = tiers.find((t) => t.id === row.tier_id)
    return {
      id: row.id,
      tierId: row.tier_id,
      tierName: tier?.name ?? 'Member',
      status: row.status === 'waitlist' ? 'waitlist' : 'active',
      startedAt: row.started_at,
      paymentStatus: row.payment_status ?? null,
      source: 'own',
      via: null,
    }
  } catch {
    return null
  }
}

/**
 * The viewer's active Space memberships whose card failed (LIVE-429). Empty when
 * billing is off, when the viewer is signed out, or when the read misses. ROOT is
 * omitted. Display only: access still ignores payment_status.
 */
export async function listMyPastDueSpaceMemberships(): Promise<PastDueSpaceMembership[]> {
  const profileId = await getMyProfileId()
  if (!profileId) return []
  try {
    if (!(await billingLive())) return []
    const { data, error } = await membershipsTable()
      .select(MEMBERSHIP_COLS)
      .eq('member_profile_id', profileId)
      .eq('status', 'active')
      .eq('payment_status', 'past_due')
    if (error || !data?.length) return []
    const pastDue = (data as MembershipRow[]).filter((row) => isPastDueSpaceMembership(row.payment_status))
    // One read of each Space and its tiers, all Spaces at once, instead of two awaits per row in turn.
    const bySpace = new Map<string, { space: NonNullable<Awaited<ReturnType<typeof getSpaceById>>>; tiers: Awaited<ReturnType<typeof readTiers>> }>()
    await Promise.all(
      [...new Set(pastDue.map((row) => row.space_id))].map(async (spaceId) => {
        const space = await getSpaceById(spaceId)
        if (!space || space.type === 'root') return
        bySpace.set(spaceId, { space, tiers: await readTiers(spaceId, false) })
      }),
    )
    const out: PastDueSpaceMembership[] = []
    for (const row of pastDue) {
      const found = bySpace.get(row.space_id)
      if (!found) continue
      const { space, tiers } = found
      const tier = tiers.find((t) => t.id === row.tier_id)
      out.push({
        membershipId: row.id,
        spaceId: space.id,
        spaceName: space.brandName?.trim() || space.name.trim() || 'this Space',
        spaceSlug: space.slug,
        tierName: tier?.name ?? 'Member',
      })
    }
    return out
  } catch {
    return []
  }
}

/**
 * Join a tier WITHOUT taking a payment. Any authenticated member (resolved via getMyProfileId). This
 * is the free path plus the fallback for a paid tier whose checkout cannot start (billing off, the
 * owner is not payout ready); the paid path is startSpaceMembershipCheckout, and its webhook writes
 * the same row with a subscription id attached. The server re-validates that the tier is real +
 * active in this Space, then inserts an active membership — or, when the tier is FULL (ADR-824)
 * and takes a waitlist, a `waitlist` row instead. A friendly fail if the member already holds an
 * open row here (the one-open unique index is the final guard against a race). Returns
 * ActionResult<{ waitlisted }> so the join card can say which outcome happened.
 *
 * `selected` is the cadence the member picked on the join surface (ADR-1374). It is a REQUEST, not
 * a fact: the row records resolveBillingInterval(tier, selected), so a yearly pick on a tier with no
 * yearly price is written as the monthly membership it actually is rather than a cadence the tier
 * cannot honor. The paid path refuses that case outright instead (createSpaceMembershipCheckout).
 */
export async function joinTier(
  spaceId: string,
  tierId: string,
  selected: BillingInterval = 'month',
): Promise<ActionResult<{ waitlisted: boolean }>> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to become a member.')

  const space = await getSpaceById(spaceId)
  if (!space) return fail('Space not found.')

  // The tier must be a real, ACTIVE tier of THIS Space (no cross-space / retired-tier joins).
  const tiers = await readTiers(spaceId, true)
  const tier = tiers.find((t) => t.id === tierId)
  if (!tier) return fail('That tier is no longer available. Pick another.')

  // SEC-028: a PAID tier is never joined here while billing is live. No payment happens in this action, so
  // the only honest writer of a paid membership is checkout (startSpaceMembershipCheckout and its
  // webhook). The join card used to make that call in the browser alone, so calling this action
  // directly handed anyone a paid tier, its linked Circle and its member benefits for free. While
  // billing is off (the beta), the display-only join stays as designed.
  // The one thing it may do is add someone to the waitlist of a FULL paid tier: that is not a membership, carries no
  // benefits and costs nothing. They pay when a place is offered (promoteMembership).
  const full = tier.capacity != null && (await tierIsFull(spaceId, tierId, tier.capacity))
  const paidTier = tier.priceCents > 0 || (tier.annualPriceCents ?? 0) > 0
  if (paidTier && (await billingLive())) {
    if (!full) return fail('This tier takes payment. Use the Join button to pay and join.')
  }

  // Already in? (A fast pre-check for a friendly message; the unique index is the real guard.)
  const existing = await readMyOpenMembership(spaceId, profileId)
  if (existing) {
    return fail(
      existing.status === 'waitlist'
        ? 'You are already on the waitlist here.'
        : 'You are already a member here.',
    )
  }

  // CAPACITY (ADR-824): a full tier takes a waitlist join when the owner turned that on, else it
  // closes with an honest message. The count is a pre-check; the insert below is the racy edge and
  // a rare over-join is corrected by the owner (promote/cancel), never a crash.
  if (full && !tier.waitlist) return fail('This tier is full.')
  const waitlisted = full

  // What this membership is actually paying (ADR-1374). Resolved from the TIER, never taken on the
  // caller's word, so the column can be trusted by anything that reads it later.
  const billingInterval = resolveBillingInterval(tier, selected)

  let membershipRowId: string | null = null
  try {
    const { data, error } = await looseMembershipsTable()
      .insert([
        {
          space_id: spaceId,
          member_profile_id: profileId,
          tier_id: tierId,
          status: waitlisted ? 'waitlist' : 'active',
          billing_interval: billingInterval,
        },
      ])
      .select(MEMBERSHIP_COLS)
      .maybeSingle()
    if (error) {
      // The one-open unique index rejects a second open row for the same member: translate the
      // race into the friendly message rather than a raw DB error.
      return fail('You are already a member here.')
    }
    membershipRowId = data?.id ?? null
    // AUTOMATION TRIGGER (ADR-561 + ADR-797): a member just joined a tier — ACTIVE joins only (a
    // waitlist spot is not a membership; the trigger fires on promotion instead). First materialize
    // a mailable Space contact for them (a join opts them into this Space's member emails, honoring
    // any prior unsubscribe), THEN fire 'member.joined' with the RESOLVED contactId. This is
    // required because a tenant Space's contacts carry profile_id NULL (the membrane law), so the
    // trigger cannot resolve the member's Space contact by profile_id alone — welcome / onboarding
    // would reach no one. Both steps are fail-safe and run in the background (not awaited).
    if (!waitlisted) {
      void (async () => {
        const contactId = await ensureSpaceMemberContact(spaceId, profileId)
        await fireSpaceTrigger(spaceId, 'member.joined', { contactId: contactId ?? undefined, profileId })
        // TIER→CIRCLE ACCESS (ADR-859): a live membership grants the tier's linked circle, if any.
        // Fail-soft by contract — the join stands regardless of the circle write.
        await syncTierCircleAccess({ spaceId, profileId, tierId, action: 'grant' })
      })().catch(() => {
        // All callees are contractually non-throwing; this is cheap insurance against a future
        // contract break, so an automation error can never surface as an unhandled rejection.
      })
    }
  } catch {
    return fail('Could not join right now. Try again.')
  }
  // Log onto the member's Space timeline (program adoption shows on Resonance, ADR-796). The
  // idempotency key is keyed to THIS membership row, not the member's lifetime: a member who cancels
  // and rejoins (a win-back, the most valuable Resonance signal) gets a fresh row id and so a fresh
  // timeline entry, instead of being silently swallowed by a stale lifetime-stable key.
  await recordSpaceMemberActivity({
    spaceId,
    spaceOwnerProfileId: space.ownerProfileId,
    memberProfileId: profileId,
    channel: 'event',
    summary: waitlisted ? `Joined waitlist: ${tier.name}` : `Joined membership: ${tier.name}`,
    idempotencyKey: `member_join:${membershipRowId ?? `${spaceId}:${profileId}`}`,
    metadata: {
      kind: waitlisted ? 'membership_waitlist' : 'membership_join',
      tierId,
      tierName: tier.name,
    },
    // Scope spine (ADR-827): first-class membership scope (the tier), dual-written next to the
    // legacy metadata.kind + tierId convention.
    scope: { kind: 'membership', id: tierId },
  })
  return ok({ waitlisted })
}

/**
 * Promote a WAITLIST membership to ACTIVE (ADR-824). Allowed for a space admin (the same bar as
 * cancelling someone else's membership). Re-checks capacity so a promotion can't overfill the tier;
 * stamps started_at to the promotion moment (that's when the membership actually starts) and fires
 * the member.joined automation exactly like a direct join. Fail-closed on permission.
 *
 * A PAID TIER IS NEVER ACTIVATED HERE while billing is live. The place is OFFERED instead ({ offered: true }): it is
 * held against the member limit, the member is told, and they become a member when they pay through the normal join.
 */
export async function promoteMembership(membershipId: string): Promise<ActionResult<{ offered: boolean }>> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in.')

  let row: MembershipRow | null = null
  try {
    const { data } = await membershipsTable()
      .select(MEMBERSHIP_COLS)
      .eq('id', membershipId)
      .maybeSingle()
    row = data
  } catch {
    row = null
  }
  if (!row) return fail('Membership not found.')
  if (row.status !== 'waitlist') return fail('Only a waitlist spot can be promoted.')

  const space = await getSpaceById(row.space_id)
  if (!space) return fail('Space not found.')
  const caps = await getSpaceCapabilities(space, profileId, { freshMembership: true })
  if (!caps.isAdmin) return fail('You do not have permission to promote members here.')

  // Capacity re-check: promoting must not overfill (the spot may have refilled since).
  const tiers = await readTiers(row.space_id, false)
  const tier = tiers.find((t) => t.id === row.tier_id)
  // Without the tier there is no telling whether it is a paid one, so nobody is let in on a guess.
  if (!tier) return fail('We could not read the tier this person is waiting for, so nothing has changed. Refresh and try again.')
  if (isPaidTier(tier) && (await billingLive())) return offerPlace(row, tier, space, profileId)
  if (tier.capacity != null && (await tierIsFull(row.space_id, row.tier_id, tier.capacity))) {
    return fail('This tier is full. Open a spot (or raise the capacity) first.')
  }

  try {
    const upd = await membershipsTable()
      .update({ status: 'active', started_at: new Date().toISOString() })
      .eq('id', membershipId)
      .eq('status', 'waitlist')
    if (upd.error) return fail('Could not promote. Try again.')
  } catch {
    return fail('Could not promote. Try again.')
  }

  const memberProfileId = row.member_profile_id
  void (async () => {
    const contactId = await ensureSpaceMemberContact(row.space_id, memberProfileId)
    await fireSpaceTrigger(row.space_id, 'member.joined', {
      contactId: contactId ?? undefined,
      profileId: memberProfileId,
    })
    // TIER→CIRCLE ACCESS (ADR-859): promotion IS the membership start — grant the tier's circle.
    await syncTierCircleAccess({
      spaceId: row.space_id,
      profileId: memberProfileId,
      tierId: row.tier_id,
      action: 'grant',
    })
  })().catch(() => {
    /* fail-safe: the promotion is recorded regardless of the automation */
  })
  await recordSpaceMemberActivity({
    spaceId: row.space_id,
    spaceOwnerProfileId: space.ownerProfileId,
    memberProfileId,
    channel: 'event',
    summary: `Joined membership: ${tier.name} (from the waitlist)`,
    idempotencyKey: `member_promote:${membershipId}`,
    metadata: { kind: 'membership_promote', tierId: row.tier_id },
    // Scope spine (ADR-827): first-class membership scope (the tier), dual-written.
    scope: row.tier_id ? { kind: 'membership', id: row.tier_id } : null,
  })
  return ok({ offered: false })
}

/** Hold a place on a paid tier for someone on its waitlist, and tell them it is open. Never makes them a member.
 *  Two admins can offer the last place to two people at once, so the places are counted again after the write and an
 *  offer that does not fit is taken back before anyone is told. */
async function offerPlace(
  row: MembershipRow,
  tier: MembershipTier,
  space: { slug: string; name: string; brandName?: string | null },
  actorId: string,
): Promise<ActionResult<{ offered: boolean }>> {
  const FULL = 'This tier is full. Open a spot (or raise the capacity) first.'
  const taken = tier.capacity == null ? 0 : await takenPlaces(row.space_id, row.tier_id, row.member_profile_id)
  if (taken === null) return fail('We could not count the places on this tier. Try again.')
  if (tier.capacity != null && taken >= tier.capacity) return fail(FULL)

  const stamp = new Date().toISOString()
  try {
    const { data, error } = await membershipsTable()
      .update({ place_offered_at: stamp })
      .eq('id', row.id)
      .eq('status', 'waitlist')
      .is('place_offered_at', null)
      .select('id')
    if (error) return fail('Could not offer the place. Try again.')
    if (!data?.length) return fail('This person already has a place waiting. They join as soon as they pay.')
  } catch {
    return fail('Could not offer the place. Try again.')
  }

  if (tier.capacity != null) {
    const after = await takenPlaces(row.space_id, row.tier_id)
    if (after === null || after > tier.capacity) {
      const undo = await membershipsTable()
        .update({ place_offered_at: null })
        .eq('id', row.id)
        .eq('status', 'waitlist')
        .eq('place_offered_at', stamp)
      if (undo.error) console.error('[promoteMembership] could not take back an offer that did not fit', undo.error)
      return fail(after === null ? 'We could not count the places on this tier. Try again.' : FULL)
    }
  }

  await notifyMembershipChange('place_open', {
    recipientId: row.member_profile_id,
    actorId,
    spaceId: row.space_id,
    spaceSlug: space.slug,
    spaceName: space.brandName?.trim() || space.name,
    tierName: tier.name,
  })
  return ok({ offered: true })
}

/** Cancel a subscription and say whether it is really over. A cancel whose answer was lost, or one that
 *  was already cancelled, errors at Stripe; the re-read settles which it was. */
async function subscriptionStopped(subscriptionId: string): Promise<boolean> {
  if (!stripe) return false
  try {
    await stripe.subscriptions.cancel(subscriptionId)
    return true
  } catch (err) {
    console.error('[cancelMembership] stripe subscription cancel failed', err)
  }
  try {
    const { status } = await stripe.subscriptions.retrieve(subscriptionId)
    return status === 'canceled' || status === 'incomplete_expired'
  } catch (err) {
    // Stripe has no such subscription, so there is nothing left to bill.
    return (err as { code?: string } | null)?.code === 'resource_missing'
  }
}

/**
 * Cancel a membership. Allowed for the MEMBER who joined OR a space admin. Reads the row (admin
 * client), checks ownership / admin, then flips status to 'cancelled' (which releases the
 * one-active guard so the member could re-join). Fail-closed on permission.
 */
export async function cancelMembership(membershipId: string): Promise<ActionResult> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to cancel a membership.')

  // stripe_subscription_id rides along (when the billing migration added it) so a PAID membership's
  // subscription can be cancelled too — without it a member cancel keeps billing and the next
  // webhook re-asserts status 'active' (which would silently re-grant tier circle access, ADR-859).
  type CancelRow = MembershipRow & { stripe_subscription_id?: string | null }
  let row: CancelRow | null = null
  try {
    const { data } = await membershipsTable()
      .select(`${MEMBERSHIP_COLS}, stripe_subscription_id`)
      .eq('id', membershipId)
      .maybeSingle()
    row = data
  } catch {
    row = null
  }
  if (!row) return fail('Membership not found.')

  // The member may always cancel their own; otherwise the caller must be a space admin. Resolve the
  // Space once here so the same handle serves both the admin check and the timeline log below.
  const space = await getSpaceById(row.space_id)
  let allowed = row.member_profile_id === profileId
  if (!allowed && space) {
    const caps = await getSpaceCapabilities(space, profileId, { freshMembership: true })
    allowed = caps.isAdmin
  }
  if (!allowed) return fail('You do not have permission to cancel this membership.')

  // BILLING GUARD (ADR-859): stop the Stripe subscription BEFORE the DB flip, immediately (no
  // period-end grace: the member asked to cancel). If Stripe cannot confirm it stopped, NOTHING
  // changes here and the caller is told to try again. Marking the membership cancelled anyway left
  // the member paying for a membership the page said was over, until the next renewal re-made it.
  if (row.stripe_subscription_id && stripe && !(await subscriptionStopped(row.stripe_subscription_id))) {
    return fail('We could not stop the payments for this membership, so nothing has changed. Try again in a minute.')
  }

  try {
    const { error } = await membershipsTable()
      .update({ status: 'cancelled' })
      .eq('id', membershipId)
    if (error) return fail('Could not cancel the membership. Try again.')
  } catch {
    return fail('Could not cancel the membership. Try again.')
  }
  // TIER→CIRCLE ACCESS (ADR-859): the membership ended — revoke the rows ITS tier granted (a
  // self-joined circle row is never touched). Awaited, so the request cannot end before the access does;
  // it never throws, and a failed write queues its own retry.
  await syncTierCircleAccess({
    spaceId: row.space_id,
    profileId: row.member_profile_id,
    tierId: row.tier_id,
    action: 'revoke',
  })
  // TELL THE MEMBER when somebody else ended it. Never for their own cancel, and never twice for a row already closed.
  if (space && row.member_profile_id !== profileId && row.status !== 'cancelled') {
    const tier = (await readTiers(row.space_id, false)).find((t) => t.id === row.tier_id)
    await notifyMembershipChange(row.status === 'waitlist' ? 'waitlist_removed' : 'ended', {
      recipientId: row.member_profile_id,
      actorId: profileId,
      spaceId: row.space_id,
      spaceSlug: space.slug,
      spaceName: space.brandName?.trim() || space.name,
      tierName: tier?.name ?? 'Space',
      paid: Boolean(row.stripe_subscription_id),
    })
  }
  // Log the departure onto the member's Space timeline (ADR-796): the comms center records arrivals AND
  // departures, so an operator's "where this person is" read stays true. Keyed to this membership row so
  // it logs exactly once per cancel.
  if (space) {
    await recordSpaceMemberActivity({
      spaceId: row.space_id,
      spaceOwnerProfileId: space.ownerProfileId,
      memberProfileId: row.member_profile_id,
      channel: 'event',
      summary: 'Cancelled their membership',
      idempotencyKey: `member_cancel:${membershipId}`,
      metadata: { kind: 'membership_cancel', tierId: row.tier_id },
      // Scope spine (ADR-827): first-class membership scope (the tier), dual-written.
      scope: row.tier_id ? { kind: 'membership', id: row.tier_id } : null,
    })
  }
  return ok()
}

/**
 * The owner's MEMBERS (member name + tier + joined date). Gated on canEditProfile (owner / admin /
 * editor). Reads the active membership rows, then resolves member display names + tier names in
 * batched lookups. FAIL-SAFE to [] for an anonymous / unauthorized caller or any error.
 */
export async function listSpaceMemberships(spaceId: string): Promise<SpaceMembership[]> {
  const caller = await getCallerProfile()
  const space = await getSpaceById(spaceId)
  if (!space) return []
  const caps = await getSpaceCapabilities(space, caller?.id ?? null, { freshMembership: true })
  if (!caps.canEditProfile && !isJanitor(caller?.webRole)) return []

  try {
    const rows = await readOpenMemberships(spaceId)
    if (rows.length === 0) return []

    // Batch-resolve member display names + tier names (one query each).
    const memberIds = [...new Set(rows.map((r) => r.member_profile_id))]
    const [names, tiers] = await Promise.all([readMemberNames(memberIds), readTiers(spaceId, false)])
    const tierName = new Map(tiers.map((t) => [t.id, t.name]))

    return rows.map((r) => ({
      id: r.id,
      spaceId: r.space_id,
      memberProfileId: r.member_profile_id,
      memberName: names.get(r.member_profile_id) ?? 'A member',
      tierId: r.tier_id,
      // An orphaned tier_id (its tier was truly removed) falls back to a generic label.
      tierName: tierName.get(r.tier_id) ?? 'Member',
      status: r.status === 'waitlist' ? 'waitlist' : 'active',
      startedAt: r.started_at,
      paymentStatus: r.payment_status ?? null,
    }))
  } catch {
    return []
  }
}
