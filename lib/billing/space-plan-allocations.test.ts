import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import type Stripe from 'stripe'

// THE WHOLE PURCHASED-ALLOWANCE PATH, IN ISOLATION (Path B pricing answers 1, 4 and 7).
//
// No network and no Stripe SDK: every event below is a fabricated object. What runs for real is the
// webhook's own router (routeSpaceSubscription, with its ordering and rollback guards), the allocation
// writer, the ledger reader and the meter seam (spaceAllowanceVerdict). What is faked is the database:
//
//   - `claim_space_plan_event` re-implements the migration's conditional UPDATE, as
//     space-subscriptions-route.test.ts does.
//   - `apply_space_plan_allocation` is a line-for-line port of the SQL function in
//     20270403010000_space_plan_allocations.sql. test/local-db/space_plan_allocations.py runs the same
//     cases against the real function on a disposable PostgreSQL, so the port cannot quietly drift.
//
// The cases, in the order a subscription lives: settle, replay, an older event out of order, a plan
// change, a cancel at the end of the term, and a ledger that cannot be read or written.

type AllocationRow = {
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

const db = vi.hoisted(() => ({
  space: {
    id: 'space-1',
    type: 'business',
    plan: 'free' as string | null,
    limits_waived: false,
    stripe_subscription_id: null as string | null,
    last_plan_event_at: null as string | null,
    last_plan_event_rank: null as number | null,
    last_plan_event_id: null as string | null,
  },
  ledger: [] as AllocationRow[],
  ledgerReadFails: false,
  ledgerWriteFails: 0, // how many of the next apply calls fail
  applyCalls: [] as Record<string, unknown>[],
  seq: 0,
}))

const ms = (iso: string | null) => (iso === null ? null : Date.parse(iso))

/** The SQL function, ported. Same order of checks, same definition of "current", same supersede. */
function applyAllocation(a: {
  _space_id: string
  _subscription_id: string
  _event_id: string
  _event_at: string
  _rows: { feature_key: string; quantity: number; source_kind: string }[]
  _close_at: string | null
  _period_start: string | null
  _period_end: string | null
  _billing_interval: string | null
  _plan_code: string | null
}) {
  const eventAt = Date.parse(a._event_at)
  let rows = a._rows
  if (a._close_at !== null && Date.parse(a._close_at) <= eventAt) rows = []
  if (db.ledger.some((r) => r.source_event_id === a._event_id || r.closed_by_event_id === a._event_id)) {
    return { status: 'replayed', written: 0, closed: 0 }
  }
  const mine = db.ledger.filter((r) => r.space_id === a._space_id)
  const marks = mine.flatMap((r) => [ms(r.effective_from)!, ...(r.closed_at ? [ms(r.closed_at)!] : [])])
  if (marks.length && eventAt < Math.max(...marks)) return { status: 'stale', written: 0, closed: 0 }

  const target = new Map<string, { feature_key: string; source_kind: string; quantity: number }>()
  for (const r of rows) {
    const k = `${r.feature_key}|${r.source_kind}`
    const held = target.get(k)
    if (!held || r.quantity > held.quantity) target.set(k, { ...r })
  }
  const current = (r: AllocationRow) => r.effective_to === null || ms(r.effective_to)! > eventAt
  const same = (x: string | null, y: string | null) => ms(x) === ms(y)

  let closed = 0
  for (const r of mine) {
    if (!current(r)) continue
    const t = target.get(`${r.feature_key}|${r.source_kind}`)
    if (r.stripe_subscription_id !== a._subscription_id && !t) continue
    const unchanged =
      t !== undefined &&
      t.quantity === r.quantity &&
      r.stripe_subscription_id === a._subscription_id &&
      same(r.effective_to, a._close_at) &&
      same(r.period_start, a._period_start) &&
      same(r.period_end, a._period_end) &&
      r.billing_interval === a._billing_interval
    if (unchanged) continue
    r.effective_to = a._event_at
    r.closed_at = a._event_at
    r.closed_by_event_id = a._event_id
    closed++
  }
  let written = 0
  for (const t of target.values()) {
    const stillCurrent = db.ledger.some(
      (r) => r.space_id === a._space_id && r.feature_key === t.feature_key && r.source_kind === t.source_kind && current(r),
    )
    if (stillCurrent) continue
    const version = Math.max(0, ...db.ledger.filter((r) => r.space_id === a._space_id && r.feature_key === t.feature_key).map((r) => r.version)) + 1
    // The table's unique index, the last lock against a double write.
    if (db.ledger.some((r) => r.source_event_id === a._event_id && r.feature_key === t.feature_key)) {
      throw new Error('23505 space_plan_allocations_source_event_uniq')
    }
    db.ledger.push({
      id: `row-${++db.seq}`,
      space_id: a._space_id,
      feature_key: t.feature_key,
      quantity: t.quantity,
      source_kind: t.source_kind,
      stripe_subscription_id: a._subscription_id,
      source_event_id: a._event_id,
      version,
      effective_from: a._event_at,
      effective_to: a._close_at,
      period_start: a._period_start,
      period_end: a._period_end,
      billing_interval: a._billing_interval,
      plan_code: a._plan_code,
      closed_at: null,
      closed_by_event_id: null,
    })
    written++
  }
  return { status: closed === 0 && written === 0 ? 'unchanged' : 'applied', written, closed }
}

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (table === 'spaces') {
        return {
          select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: { ...db.space }, error: null }) }) }),
          update: (patch: Record<string, unknown>) => {
            const filters: [string, unknown][] = []
            const chain = {
              eq: (c: string, v: unknown) => (filters.push([c, v]), chain),
              then: (resolve: (v: unknown) => unknown) => {
                const row = db.space as unknown as Record<string, unknown>
                if (filters.every(([c, v]) => row[c] === v)) Object.assign(db.space, patch)
                return Promise.resolve({ error: null }).then(resolve)
              },
            }
            return chain
          },
        }
      }
      if (table === 'space_plan_allocations') {
        const eqs: [string, unknown][] = []
        let lte: number | null = null
        let after: number | null = null
        let newestFirst = false
        const chain = {
          select: () => chain,
          eq: (c: string, v: unknown) => (eqs.push([c, v]), chain),
          lte: (_c: string, v: string) => ((lte = Date.parse(v)), chain),
          or: (f: string) => ((after = Date.parse(f.split('effective_to.gt.')[1]!)), chain),
          order: (_c: string, o?: { ascending?: boolean }) => ((newestFirst = o?.ascending === false), chain),
          then: (resolve: (v: unknown) => unknown) => {
            if (db.ledgerReadFails) return Promise.resolve({ data: null, error: { message: 'ledger unreadable' } }).then(resolve)
            const data = db.ledger.filter(
              (r) =>
                eqs.every(([c, v]) => (r as unknown as Record<string, unknown>)[c] === v) &&
                (lte === null || ms(r.effective_from)! <= lte) &&
                (after === null || r.effective_to === null || ms(r.effective_to)! > after),
            )
            if (newestFirst) data.sort((x, y) => y.version - x.version)
            return Promise.resolve({ data: data.map((r) => ({ ...r })), error: null }).then(resolve)
          },
        }
        return chain
      }
      throw new Error(`unexpected table ${table}`)
    },
    rpc: (fn: string, args: Record<string, unknown>) => {
      if (fn === 'claim_space_plan_event') {
        const curAt = ms(db.space.last_plan_event_at)
        const nextAt = Date.parse(args._event_created as string)
        const curRank = db.space.last_plan_event_rank ?? 0
        const nextRank = (args._event_rank as number | undefined) ?? 0
        const claimed = curAt === null || curAt < nextAt || (curAt === nextAt && (curRank === 0 || nextRank === 0 || nextRank >= curRank))
        if (!claimed) return Promise.resolve({ data: null, error: null })
        db.space.last_plan_event_at = new Date(nextAt).toISOString()
        db.space.last_plan_event_rank = nextRank
        db.space.last_plan_event_id = (args._event_id as string | null) ?? null
        return Promise.resolve({ data: true, error: null })
      }
      if (fn === 'apply_space_plan_allocation') {
        db.applyCalls.push(args)
        if (db.ledgerWriteFails > 0) {
          db.ledgerWriteFails--
          return Promise.resolve({ data: null, error: { message: 'ledger unwritable' } })
        }
        return Promise.resolve({ data: applyAllocation(args as Parameters<typeof applyAllocation>[0]), error: null })
      }
      return Promise.resolve({ data: null, error: { message: `unknown rpc ${fn}` } })
    },
  }),
}))

// The plan write is the existing reconciler's job. It is stubbed to move the fake Space's plan, which is
// what the meter seam then reads.
vi.mock('@/lib/pricing/space-plan', () => ({
  setSpaceAddons: (_spaceId: string, target: { plan: string }) => ((db.space.plan = target.plan), Promise.resolve({ ok: true })),
  setSpacePlan: (_spaceId: string, plan: string) => ((db.space.plan = plan), Promise.resolve({ ok: true, plan })),
}))
vi.mock('./space-subscription-items', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./space-subscription-items')>()
  return { ...actual, persistSpaceSubscriptionItems: () => Promise.resolve() }
})
vi.mock('@/lib/spaces/seats', () => ({ setSpaceSeatQuantity: () => Promise.resolve() }))
vi.mock('@/lib/spaces/tier-circle', () => ({ syncTierCircleAccess: () => Promise.resolve() }))
vi.mock('./beta-founding', () => ({ grantBetaFounding: () => Promise.resolve({ granted: false }) }))
vi.mock('@/lib/founding/status', () => ({ lapseFoundingStatus: () => Promise.resolve({ ok: true }) }))
vi.mock('./subscription-receipt', () => ({
  sendSpacePlanReceipt: () => Promise.resolve(),
  sendSpaceMembershipReceipts: () => Promise.resolve(),
  sendGuestSpaceMembershipReceipts: () => Promise.resolve(),
}))
vi.mock('./membership-billing-review', () => ({ captureMembershipConflict: () => Promise.resolve() }))
vi.mock('@/lib/pricing/settings', () => ({ featureGatesLive: () => Promise.resolve(true) }))
vi.mock('@/lib/collective/member-spaces-store', async () => {
  const { asSpacePlan } = await import('@/lib/pricing/plans')
  return { inheritedSpacePlan: (_id: string, plan: string | null) => Promise.resolve(asSpacePlan(plan)) }
})

import { routeSpaceSubscription } from './space-subscriptions'
import { allocationWriteFor, applySpacePlanAllocation, reconcileSpacePlanAllocation } from './space-plan-allocations'
import { spaceAllowanceVerdict } from '@/lib/pricing/space-allowance'
import { purchasedAllowances, spaceAllocationHistory } from '@/lib/pricing/allocations'
import { PLAN_MIX_METADATA_KEY, PLANNER_METER_KEYS, encodePlanSelection } from '@/lib/pricing/allocation-plan'
import { PLACEHOLDER_METER_LIMITS } from '@/lib/pricing/feature-meters'
import { limits, presets, startPlan, type Plan } from '@/lib/apps/plan-preview'

const CREATED = 'customer.subscription.created'
const UPDATED = 'customer.subscription.updated'
const DELETED = 'customer.subscription.deleted'

const T0 = 1_800_000_000 // the settle, unix seconds
const DAY = 86_400
const PERIOD_END = T0 + 30 * DAY
const iso = (sec: number) => new Date(sec * 1000).toISOString()
const at = (sec: number) => vi.setSystemTime(new Date(sec * 1000))

const BUSINESS_QR = PLACEHOLDER_METER_LIMITS.space_qr!.business! // 3 until February 1, 2027
const FREE_QR = PLACEHOLDER_METER_LIMITS.space_qr!.free! // 0

const mix = (over: Partial<Plan> = {}): Plan => ({ ...startPlan(), ...over })
const BALANCED_99 = mix() // 62 codes
const AGENCY_90 = mix({ price: 90, parts: [...presets.Agency] })
const codesFor = (plan: Plan) => limits(plan).codes!

/** A fabricated Stripe subscription carrying a plan mix. The price is an inline one with no catalog
 *  key, so the existing reconciler takes its `metadata.plan` path. */
function mixSub(plan: Plan | null, over: Record<string, unknown> = {}): Stripe.Subscription {
  const code = plan ? encodePlanSelection(plan) : null
  return {
    id: 'sub_mix_1',
    object: 'subscription',
    status: 'active',
    created: T0,
    customer: 'cus_1',
    cancel_at: null,
    cancel_at_period_end: false,
    current_period_start: T0,
    current_period_end: PERIOD_END,
    items: { data: [{ id: 'si_1', quantity: 1, price: { id: 'price_inline', unit_amount: 9900, recurring: { interval: 'month' }, metadata: {} } }] },
    metadata: { kind: 'space_plan', space_id: 'space-1', plan: 'business', billing_interval: 'month', ...(code ? { [PLAN_MIX_METADATA_KEY]: code } : {}) },
    ...over,
  } as unknown as Stripe.Subscription
}
const ev = (created: number, type: string, id: string) => ({ created, type, id })
const qr = (used: number) => spaceAllowanceVerdict('space-1', 'space_qr', used, { alwaysOn: true })
const current = (key = 'space_qr') => db.ledger.filter((r) => r.feature_key === key && (r.effective_to === null || Date.parse(r.effective_to) > Date.now()))

async function settle() {
  at(T0 + 5)
  await routeSpaceSubscription(mixSub(BALANCED_99), ev(T0, CREATED, 'evt_settle'))
}

beforeEach(() => {
  vi.useFakeTimers()
  at(T0)
  Object.assign(db.space, {
    plan: 'free',
    type: 'business',
    limits_waived: false,
    stripe_subscription_id: null,
    last_plan_event_at: null,
    last_plan_event_rank: null,
    last_plan_event_id: null,
  })
  db.ledger = []
  db.ledgerReadFails = false
  db.ledgerWriteFails = 0
  db.applyCalls = []
  db.seq = 0
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('settle: the subscription pays, the allocation is written, the seam returns the purchased cap', () => {
  it('before any purchase a free Space has no managed codes', async () => {
    expect(await qr(0)).toMatchObject({ allowed: false, allowance: FREE_QR, plan: 'free' })
  })

  it('writes one version-1 row per mapped meter, tied to the subscription, the event and the period', async () => {
    await settle()
    expect(db.ledger).toHaveLength(Object.keys(PLANNER_METER_KEYS).length)
    const row = db.ledger.find((r) => r.feature_key === 'space_qr')!
    expect(row).toMatchObject({
      space_id: 'space-1',
      quantity: 62,
      source_kind: 'mix',
      stripe_subscription_id: 'sub_mix_1',
      source_event_id: 'evt_settle',
      version: 1,
      effective_from: iso(T0),
      effective_to: null,
      period_start: iso(T0),
      period_end: iso(PERIOD_END),
      billing_interval: 'month',
      plan_code: 'v4|s|99|m|100.100.100.100.100.100||qr',
    })
    // Every quantity is the planner's own number for that meter, recomputed on the server.
    const planner = limits(BALANCED_99)
    for (const [plannerKey, featureKey] of Object.entries(PLANNER_METER_KEYS)) {
      expect(db.ledger.find((r) => r.feature_key === featureKey)?.quantity, plannerKey).toBe(planner[plannerKey])
    }
  })

  it('the seam now answers the purchased cap, above the Business cap', async () => {
    await settle()
    expect(db.space.plan).toBe('business')
    expect(await qr(BUSINESS_QR)).toMatchObject({ allowed: true, allowance: 62, remaining: 62 - BUSINESS_QR, purchased: 62, purchasedApplies: true })
    expect((await qr(50)).allowed).toBe(true)
    expect((await qr(62)).allowed).toBe(false)
    expect((await purchasedAllowances('space-1')).space_qr).toBe(62)
  })

  it('a trial counts as settled, an unpaid first invoice does not', async () => {
    await routeSpaceSubscription(mixSub(BALANCED_99, { status: 'incomplete' }), ev(T0, CREATED, 'evt_incomplete'))
    expect(db.ledger).toHaveLength(0)
    expect(db.applyCalls).toHaveLength(0)
    await routeSpaceSubscription(mixSub(BALANCED_99, { status: 'trialing' }), ev(T0 + 1, UPDATED, 'evt_trial'))
    expect(current()).toHaveLength(1)
  })

  it('a selection that was tampered with grants nothing', async () => {
    const sub = mixSub(null)
    ;(sub.metadata as Record<string, string>)[PLAN_MIX_METADATA_KEY] = 'v4|s|99|m|100.100.100.100.100.100||qr|codes=100000'
    await routeSpaceSubscription(sub, ev(T0, CREATED, 'evt_tampered'))
    expect(db.ledger).toHaveLength(0)
    expect((await qr(BUSINESS_QR)).allowance).toBe(BUSINESS_QR)
  })

  it('an ordinary plan subscription with no mix writes nothing and keeps its plan cap', async () => {
    await routeSpaceSubscription(mixSub(null), ev(T0, CREATED, 'evt_plain'))
    expect(db.ledger).toHaveLength(0)
    expect(await qr(0)).toMatchObject({ allowance: BUSINESS_QR, purchasedApplies: false })
  })
})

describe('replay: the same event delivered again writes no second row', () => {
  it('a redelivery of the settle event leaves the ledger exactly as it was', async () => {
    await settle()
    const before = JSON.stringify(db.ledger)
    await routeSpaceSubscription(mixSub(BALANCED_99), ev(T0, CREATED, 'evt_settle'))
    await routeSpaceSubscription(mixSub(BALANCED_99), ev(T0, CREATED, 'evt_settle'))
    expect(JSON.stringify(db.ledger)).toBe(before)
    expect(db.ledger.filter((r) => r.feature_key === 'space_qr')).toHaveLength(1)
  })

  it('the ledger itself calls a known event id a replay, even with different rows', async () => {
    await settle()
    const args = allocationWriteFor(mixSub(AGENCY_90), 'active', { created: T0 + 50, id: 'evt_settle' })!
    expect(await applySpacePlanAllocation(args)).toEqual({ status: 'replayed', written: 0, closed: 0 })
    expect(current()[0]!.quantity).toBe(62)
  })

  it('the .created and .updated pair of one checkout (same second, same selection) writes once', async () => {
    await settle()
    await routeSpaceSubscription(mixSub(BALANCED_99), ev(T0, UPDATED, 'evt_settle_updated'))
    expect(db.ledger.filter((r) => r.feature_key === 'space_qr')).toHaveLength(1)
    expect(db.ledger.every((r) => r.source_event_id === 'evt_settle')).toBe(true)
  })

  it("the owner's own tab recording the checkout (no event) and the webhook agree on one row", async () => {
    at(T0 + 2)
    await routeSpaceSubscription(mixSub(BALANCED_99)) // recordSpacePlanFromSessionId passes no event
    expect(current()).toHaveLength(1)
    await routeSpaceSubscription(mixSub(BALANCED_99), ev(T0, CREATED, 'evt_settle'))
    expect(db.ledger.filter((r) => r.feature_key === 'space_qr')).toHaveLength(1)
  })
})

describe('out of order: an older event arriving late is ignored', () => {
  it('the watermark skips it before the ledger is touched', async () => {
    await settle()
    at(T0 + 1005)
    await routeSpaceSubscription(mixSub(AGENCY_90), ev(T0 + 1000, UPDATED, 'evt_change'))
    const before = JSON.stringify(db.ledger)
    const calls = db.applyCalls.length
    // A stale snapshot from before the change, delivered last.
    await routeSpaceSubscription(mixSub(BALANCED_99), ev(T0 + 500, UPDATED, 'evt_late'))
    expect(db.applyCalls).toHaveLength(calls)
    expect(JSON.stringify(db.ledger)).toBe(before)
    expect((await qr(0)).allowance).toBe(codesFor(AGENCY_90))
  })

  it('the ledger has its own lock: an older event is stale even if the watermark let it through', async () => {
    await settle()
    at(T0 + 1005)
    await routeSpaceSubscription(mixSub(AGENCY_90), ev(T0 + 1000, UPDATED, 'evt_change'))
    const late = allocationWriteFor(mixSub(BALANCED_99), 'active', { created: T0 + 500, id: 'evt_late' })!
    expect(await applySpacePlanAllocation(late)).toEqual({ status: 'stale', written: 0, closed: 0 })
    expect(current()[0]!.quantity).toBe(codesFor(AGENCY_90))
  })

  it('an old cancel cannot close a newer allocation', async () => {
    await settle()
    at(T0 + 1005)
    await routeSpaceSubscription(mixSub(AGENCY_90), ev(T0 + 1000, UPDATED, 'evt_change'))
    const lateCancel = allocationWriteFor(mixSub(BALANCED_99, { status: 'canceled' }), 'canceled', { created: T0 + 10, id: 'evt_old_cancel' })!
    expect((await applySpacePlanAllocation(lateCancel)).status).toBe('stale')
    expect(current()).toHaveLength(1)
  })
})

describe('plan change: the old allocation is superseded and its history is kept', () => {
  it('closes version 1 and writes version 2, and the seam reads the new cap', async () => {
    await settle()
    at(T0 + 1005)
    await routeSpaceSubscription(mixSub(AGENCY_90), ev(T0 + 1000, UPDATED, 'evt_change'))

    const history = await spaceAllocationHistory('space-1', 'space_qr')
    expect(history).toHaveLength(2)
    const v1 = db.ledger.find((r) => r.feature_key === 'space_qr' && r.version === 1)!
    const v2 = db.ledger.find((r) => r.feature_key === 'space_qr' && r.version === 2)!
    // Version 1 is closed, never overwritten: its quantity and its origin are intact.
    expect(v1).toMatchObject({ quantity: 62, source_event_id: 'evt_settle', effective_from: iso(T0), effective_to: iso(T0 + 1000), closed_at: iso(T0 + 1000), closed_by_event_id: 'evt_change' })
    expect(v2).toMatchObject({ quantity: codesFor(AGENCY_90), source_event_id: 'evt_change', effective_from: iso(T0 + 1000), effective_to: null })
    expect(codesFor(AGENCY_90)).not.toBe(62)
    expect(current()).toHaveLength(1)
    expect((await qr(0)).allowance).toBe(codesFor(AGENCY_90))
  })

  it('a change to a smaller mix lowers the cap for growth and keeps what exists', async () => {
    await settle()
    const smaller = mix({ price: 60 })
    expect(codesFor(smaller)).toBeLessThan(40)
    at(T0 + 1005)
    await routeSpaceSubscription(mixSub(smaller), ev(T0 + 1000, UPDATED, 'evt_smaller'))
    const v = await qr(40) // 40 codes were made under the 62-code mix
    expect(v).toMatchObject({ allowance: codesFor(smaller), effective: 40, grandfathered: true, remaining: 0, allowed: false })
  })

  it('a renewal into the next period writes the next version with the new period, same quantity', async () => {
    await settle()
    at(PERIOD_END + 5)
    const renewed = mixSub(BALANCED_99, { current_period_start: PERIOD_END, current_period_end: PERIOD_END + 30 * DAY })
    await routeSpaceSubscription(renewed, ev(PERIOD_END, UPDATED, 'evt_renewal'))
    const rows = db.ledger.filter((r) => r.feature_key === 'space_qr')
    expect(rows.map((r) => [r.version, r.quantity, r.period_start])).toEqual([[1, 62, iso(T0)], [2, 62, iso(PERIOD_END)]])
    expect(current()).toHaveLength(1)
    // An event that changes nothing (a card update) writes nothing.
    await routeSpaceSubscription(renewed, ev(PERIOD_END + 60, UPDATED, 'evt_card'))
    expect(db.ledger.filter((r) => r.feature_key === 'space_qr')).toHaveLength(2)
  })

  it('a mix removed from the subscription closes the allocation and returns to the plan cap', async () => {
    await settle()
    at(T0 + 1005)
    await routeSpaceSubscription(mixSub(null), ev(T0 + 1000, UPDATED, 'evt_no_mix'))
    expect(current()).toHaveLength(0)
    expect(db.ledger.filter((r) => r.feature_key === 'space_qr')).toHaveLength(1) // history kept
    expect((await qr(0)).allowance).toBe(BUSINESS_QR)
  })
})

describe('cancel: the cap returns to the plan cap at the end of the term, and nothing existing is refused retroactively', () => {
  async function scheduleCancel() {
    await settle()
    at(T0 + 3 * DAY)
    await routeSpaceSubscription(
      mixSub(BALANCED_99, { cancel_at_period_end: true, cancel_at: PERIOD_END }),
      ev(T0 + 3 * DAY, UPDATED, 'evt_cancel_scheduled'),
    )
  }

  it('through the paid term the purchased cap still applies', async () => {
    await scheduleCancel()
    expect(current()[0]).toMatchObject({ quantity: 62, version: 2, effective_to: iso(PERIOD_END) })
    at(PERIOD_END - 60)
    expect(await qr(40)).toMatchObject({ allowed: true, allowance: 62, remaining: 22 })
  })

  it('at the term end the allocation lapses by itself, with no further event', async () => {
    await scheduleCancel()
    at(PERIOD_END + 1)
    // The plan is still Business here (the final event has not arrived): the cap is the PLAN cap again.
    const v = await qr(40)
    expect(v.allowance).toBe(BUSINESS_QR)
    expect(v.purchasedApplies).toBe(false)
    // NOTHING EXISTING IS REFUSED RETROACTIVELY: the 40 codes stand, and only the 41st is refused.
    expect(v).toMatchObject({ effective: 40, grandfathered: true, remaining: 0, allowed: false })
    expect(db.ledger.filter((r) => r.feature_key === 'space_qr')).toHaveLength(2) // nothing deleted
  })

  it('the final cancellation event closes the rows and the Space returns to the free cap, keeping what it made', async () => {
    await scheduleCancel()
    at(PERIOD_END + 2)
    await routeSpaceSubscription(mixSub(BALANCED_99, { status: 'canceled', cancel_at_period_end: true, cancel_at: PERIOD_END }), ev(PERIOD_END, DELETED, 'evt_deleted'))
    expect(db.space.plan).toBe('free')
    expect(current()).toHaveLength(0)
    const v = await qr(40)
    expect(v).toMatchObject({ allowance: FREE_QR, effective: 40, grandfathered: true, remaining: 0, allowed: false, plan: 'free' })
    // The ledger still holds every version ever written for the meter.
    expect((await spaceAllocationHistory('space-1', 'space_qr')).map((r) => r.version)).toEqual([2, 1])
  })

  it('an immediate cancel closes the open rows at the event, recording which event closed them', async () => {
    await settle()
    at(T0 + 9 * DAY)
    await routeSpaceSubscription(mixSub(BALANCED_99, { status: 'canceled' }), ev(T0 + 9 * DAY, DELETED, 'evt_deleted_now'))
    const row = db.ledger.find((r) => r.feature_key === 'space_qr')!
    expect(row).toMatchObject({ effective_to: iso(T0 + 9 * DAY), closed_at: iso(T0 + 9 * DAY), closed_by_event_id: 'evt_deleted_now', quantity: 62 })
    // A redelivered cancellation closes nothing twice.
    expect((await reconcileSpacePlanAllocation(mixSub(BALANCED_99, { status: 'canceled' }), 'canceled', { created: T0 + 9 * DAY, id: 'evt_deleted_now' })).status).toBe('replayed')
  })

  it('a cancel that is taken back reopens the allocation as a new version', async () => {
    await scheduleCancel()
    at(T0 + 5 * DAY)
    await routeSpaceSubscription(mixSub(BALANCED_99), ev(T0 + 5 * DAY, UPDATED, 'evt_resumed'))
    expect(current()[0]).toMatchObject({ version: 3, quantity: 62, effective_to: null })
    at(PERIOD_END + 1)
    expect((await qr(40)).allowance).toBe(62)
  })

  it("a late cancellation of an OLD subscription cannot close a newer subscription's rows for other meters", async () => {
    await settle()
    at(T0 + 2005)
    // The Space is now on a second subscription that bought only the Mindmap expansion.
    const addOnOnly = mixSub(mix({ mode: 'solo', standalone: [], selected: ['maps'] }), { id: 'sub_addon_2' })
    await routeSpaceSubscription(addOnOnly, ev(T0 + 2000, UPDATED, 'evt_addon'))
    await routeSpaceSubscription(mixSub(BALANCED_99, { status: 'canceled' }), ev(T0 + 3000, DELETED, 'evt_old_sub_deleted'))
    at(T0 + 3005)
    expect(current('space_qr')).toHaveLength(0) // the old subscription's own rows are closed
    expect(current('mindmap_expanded')).toHaveLength(1) // the newer subscription's row is untouched
  })
})

describe('🔴 fail-safe: the ledger cannot be read', () => {
  it('the seam falls back to the plan cap and never throws or refuses on the failure', async () => {
    await settle()
    db.ledgerReadFails = true
    const below = await qr(BUSINESS_QR - 1)
    expect(below).toMatchObject({ allowed: true, allowance: BUSINESS_QR, purchased: null, purchasedApplies: false })
    expect(await purchasedAllowances('space-1')).toEqual({})
    db.ledgerReadFails = false
    expect((await qr(BUSINESS_QR)).allowance).toBe(62) // readable again: the purchase is back
  })
})

describe('the ledger cannot be written', () => {
  it('a paid mix that cannot be recorded throws, the watermark is rolled back, and the retry applies it', async () => {
    db.ledgerWriteFails = 1
    await expect(routeSpaceSubscription(mixSub(BALANCED_99), ev(T0, CREATED, 'evt_settle'))).rejects.toThrow(/allocation write failed/)
    expect(db.ledger).toHaveLength(0)
    expect(db.space.last_plan_event_at).toBeNull() // released, so Stripe's retry is not read as stale
    await routeSpaceSubscription(mixSub(BALANCED_99), ev(T0, CREATED, 'evt_settle'))
    expect(current()).toHaveLength(1)
  })

  it('an ordinary subscription with no mix is never held up by an unreachable ledger', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    db.ledgerWriteFails = 1
    await expect(routeSpaceSubscription(mixSub(null), ev(T0, CREATED, 'evt_plain'))).resolves.toBe(true)
    expect(db.space.plan).toBe('business')
    expect(db.space.last_plan_event_id).toBe('evt_plain')
  })
})

describe('allocationWriteFor, the pure decision', () => {
  it('nothing to do without a Space, or before payment settles', () => {
    const noSpace = mixSub(BALANCED_99)
    ;(noSpace.metadata as Record<string, string>).space_id = ''
    expect(allocationWriteFor(noSpace, 'active', { created: T0, id: 'e' })).toBeNull()
    expect(allocationWriteFor(mixSub(BALANCED_99), 'pending', { created: T0, id: 'e' })).toBeNull()
  })

  it('past due keeps the allocation, as it keeps the plan', () => {
    expect(allocationWriteFor(mixSub(BALANCED_99, { status: 'past_due' }), 'past_due', { created: T0, id: 'e' })!.grants.length).toBeGreaterThan(0)
  })

  it('reads the period from the items when the subscription does not carry it (newer Stripe versions)', () => {
    const sub = mixSub(BALANCED_99, { current_period_start: undefined, current_period_end: undefined })
    Object.assign(sub.items.data[0]!, { current_period_start: T0, current_period_end: PERIOD_END })
    expect(allocationWriteFor(sub, 'active', { created: T0, id: 'e' })).toMatchObject({ periodStartIso: iso(T0), periodEndIso: iso(PERIOD_END) })
  })

  it('cancel at the period end with no cancel_at falls back to the period end', () => {
    const args = allocationWriteFor(mixSub(BALANCED_99, { cancel_at_period_end: true }), 'active', { created: T0, id: 'e' })!
    expect(args.closeAtIso).toBe(iso(PERIOD_END))
  })

  it('a cancelled subscription asks for an empty target and no close date', () => {
    expect(allocationWriteFor(mixSub(BALANCED_99, { status: 'canceled' }), 'canceled', { created: T0, id: 'e' })).toMatchObject({ grants: [], closeAtIso: null, hasSelection: true })
  })

  it('sends the selection and never a client total', () => {
    const args = allocationWriteFor(mixSub(BALANCED_99), 'active', { created: T0, id: 'evt_1' })!
    expect(args.planCode).toBe('v4|s|99|m|100.100.100.100.100.100||qr')
    expect(args.eventId).toBe('evt_1')
    expect(args.grants.find((g) => g.featureKey === 'space_qr')).toEqual({ featureKey: 'space_qr', quantity: 62, sourceKind: 'mix' })
  })
})
