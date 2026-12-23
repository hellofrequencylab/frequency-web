// THE PURCHASED-ALLOWANCE READER (Path B pricing answer 1). Server-only.
//
// Reads `space_plan_allocations` (supabase/migrations/20270403010000_space_plan_allocations.sql): what a
// Space actually bought of each meter, from a settled subscription. lib/pricing/space-allowance.ts
// (spaceAllowanceVerdict) is the one place that turns this into a cap. Call the seam, not this file,
// when the question is "may this Space add one more".
//
// 🔴 FAIL-SAFE: A FAILED READ IS "NO ALLOCATION", NEVER AN ERROR. An allocation can only RAISE a cap, so
// an unreadable ledger leaves the Space on its plan's own cap. Nothing here throws, and nothing here can
// turn a cap on or lower one.
//
// NEVER STACKED (answer 4). When more than one current row names a meter (a mix and an add-on, or two
// subscriptions), the answer is the LARGEST, never the sum.
//
// CURRENT means effective_from <= now and (effective_to is null or effective_to > now). A subscription
// set to cancel carries its term end in effective_to, so the allowance lapses at that moment with no
// further write.

import { createAdminClient } from '@/lib/supabase/admin'
import { isAllocationFeatureKey, type AllocationSourceKind } from '@/lib/pricing/allocation-plan'

/** The ledger table. One name, so the writer and the reader cannot drift. */
const SPACE_PLAN_ALLOCATIONS_TABLE = 'space_plan_allocations'

/** One ledger row as the app reads it (camelCased). The reads below are narrow and loosely typed the
 *  way neighbouring billing code is, so a table that is not deployed yet fails soft, not at build. */
interface SpacePlanAllocation {
  id: string
  spaceId: string
  featureKey: string
  quantity: number
  sourceKind: AllocationSourceKind
  stripeSubscriptionId: string
  sourceEventId: string
  version: number
  effectiveFrom: string
  effectiveTo: string | null
  periodStart: string | null
  periodEnd: string | null
  billingInterval: 'month' | 'year' | null
  planCode: string | null
  closedAt: string | null
  closedByEventId: string | null
}

interface AllocationRow {
  id: string
  space_id: string
  feature_key: string
  quantity: number
  source_kind: string
  stripe_subscription_id: string
  source_event_id: string
  version: number
  effective_from: string
  effective_to: string | null
  period_start: string | null
  period_end: string | null
  billing_interval: string | null
  plan_code: string | null
  closed_at: string | null
  closed_by_event_id: string | null
}

const ALLOCATION_COLUMNS =
  'id, space_id, feature_key, quantity, source_kind, stripe_subscription_id, source_event_id, version, effective_from, effective_to, period_start, period_end, billing_interval, plan_code, closed_at, closed_by_event_id'

type RowsResult = { data: AllocationRow[] | null; error: unknown }
type CurrentQuery = PromiseLike<RowsResult> & {
  eq: (column: string, value: string) => CurrentQuery
  lte: (column: string, value: string) => CurrentQuery
  or: (filter: string) => CurrentQuery
  order: (column: string, opts?: { ascending?: boolean }) => CurrentQuery
}
type AllocationClient = { from: (table: string) => { select: (columns: string) => CurrentQuery } }

function toAllocation(r: AllocationRow): SpacePlanAllocation {
  return {
    id: r.id,
    spaceId: r.space_id,
    featureKey: r.feature_key,
    quantity: r.quantity,
    sourceKind: r.source_kind === 'addon' ? 'addon' : 'mix',
    stripeSubscriptionId: r.stripe_subscription_id,
    sourceEventId: r.source_event_id,
    version: r.version,
    effectiveFrom: r.effective_from,
    effectiveTo: r.effective_to,
    periodStart: r.period_start,
    periodEnd: r.period_end,
    billingInterval: r.billing_interval === 'year' ? 'year' : r.billing_interval === 'month' ? 'month' : null,
    planCode: r.plan_code,
    closedAt: r.closed_at,
    closedByEventId: r.closed_by_event_id,
  }
}

/** Is this row in force at `atMs`? PURE. The query already filters on the dates; this re-checks them so
 *  a clock difference between the app and the database can never count a lapsed row. */
export function allocationCurrentAt(row: { effectiveFrom: string; effectiveTo: string | null }, atMs: number): boolean {
  const from = Date.parse(row.effectiveFrom)
  if (!Number.isFinite(from) || from > atMs) return false
  if (row.effectiveTo === null) return true
  const to = Date.parse(row.effectiveTo)
  return Number.isFinite(to) && to > atMs
}

/** The largest quantity per meter across the given rows. PURE. Never a sum (answer 4). */
export function highestQuantityByFeature(rows: readonly { featureKey: string; quantity: number }[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const row of rows) {
    const quantity = Math.trunc(Number(row.quantity))
    if (!Number.isFinite(quantity) || quantity < 0) continue
    if (!Object.hasOwn(out, row.featureKey) || quantity > out[row.featureKey]!) out[row.featureKey] = quantity
  }
  return out
}

async function readCurrentRows(spaceId: string, featureKey: string | null, atMs: number): Promise<SpacePlanAllocation[]> {
  const id = (spaceId ?? '').trim()
  if (!id) return []
  try {
    const nowIso = new Date(atMs).toISOString()
    const db = createAdminClient() as unknown as AllocationClient
    let query = db.from(SPACE_PLAN_ALLOCATIONS_TABLE).select(ALLOCATION_COLUMNS).eq('space_id', id)
    if (featureKey) query = query.eq('feature_key', featureKey)
    const { data, error } = await query.lte('effective_from', nowIso).or(`effective_to.is.null,effective_to.gt.${nowIso}`)
    if (error || !Array.isArray(data)) return []
    return data.map(toAllocation).filter((row) => allocationCurrentAt(row, atMs))
  } catch {
    return []
  }
}

/** Every allocation row in force for a Space right now. FAIL-SAFE to an empty list. */
export async function currentSpaceAllocations(spaceId: string, opts: { atMs?: number } = {}): Promise<SpacePlanAllocation[]> {
  return readCurrentRows(spaceId, null, opts.atMs ?? Date.now())
}

/** The purchased quantity per server meter key for a Space right now: `{ space_qr: 51, ... }`. A meter
 *  the Space bought nothing for is absent. FAIL-SAFE to `{}` (no allocation). */
export async function purchasedAllowances(spaceId: string, opts: { atMs?: number } = {}): Promise<Record<string, number>> {
  return highestQuantityByFeature(await currentSpaceAllocations(spaceId, opts))
}

/** The purchased quantity of ONE meter for a Space right now, or null when it bought none (or the read
 *  failed). What spaceAllowanceVerdict asks. A key that can never be bought answers null with no read. */
export async function purchasedAllowance(
  spaceId: string,
  featureKey: string,
  opts: { atMs?: number } = {},
): Promise<number | null> {
  if (!isAllocationFeatureKey(featureKey)) return null
  const rows = await readCurrentRows(spaceId, featureKey, opts.atMs ?? Date.now())
  const best = highestQuantityByFeature(rows.filter((row) => row.featureKey === featureKey))[featureKey]
  return typeof best === 'number' ? best : null
}

/** A Space's whole allocation history for one meter, newest version first (support and audit). FAIL-SAFE
 *  to an empty list. */
export async function spaceAllocationHistory(spaceId: string, featureKey: string): Promise<SpacePlanAllocation[]> {
  const id = (spaceId ?? '').trim()
  if (!id || !featureKey) return []
  try {
    const db = createAdminClient() as unknown as AllocationClient
    const { data, error } = await db
      .from(SPACE_PLAN_ALLOCATIONS_TABLE)
      .select(ALLOCATION_COLUMNS)
      .eq('space_id', id)
      .eq('feature_key', featureKey)
      .order('version', { ascending: false })
    if (error || !Array.isArray(data)) return []
    return data.map(toAllocation)
  } catch {
    return []
  }
}
