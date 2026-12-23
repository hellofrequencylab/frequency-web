import { describe, it, expect, beforeEach, vi } from 'vitest'

// THE PURCHASED-ALLOWANCE READER. Two properties matter:
//   1. FAIL-SAFE: an error, a throw or a malformed answer is "no allocation". Nothing here throws.
//   2. NEVER STACKED: several current rows for one meter answer the LARGEST, never the sum, and a row
//      outside its dates does not count even if the database returned it.

type Row = Record<string, unknown>
const state: { rows: Row[]; error: unknown; throws: boolean; calls: { table: string; filters: [string, string, string][] }[] } = {
  rows: [],
  error: null,
  throws: false,
  calls: [],
}

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (state.throws) throw new Error('db down')
      const call = { table, filters: [] as [string, string, string][] }
      state.calls.push(call)
      const chain = {
        select: () => chain,
        eq: (c: string, v: string) => (call.filters.push(['eq', c, v]), chain),
        lte: (c: string, v: string) => (call.filters.push(['lte', c, v]), chain),
        or: (f: string) => (call.filters.push(['or', f, '']), chain),
        order: () => chain,
        then: (resolve: (v: unknown) => unknown) =>
          Promise.resolve({
            data: state.error
              ? null
              : state.rows.filter((r) => call.filters.every(([op, c, v]) => op !== 'eq' || r[c] === v)),
            error: state.error,
          }).then(resolve),
      }
      return chain
    },
  }),
}))

import {
  allocationCurrentAt,
  currentSpaceAllocations,
  highestQuantityByFeature,
  purchasedAllowance,
  purchasedAllowances,
  spaceAllocationHistory,
} from './allocations'

const NOW = Date.parse('2027-03-01T00:00:00.000Z')
const row = (over: Row = {}): Row => ({
  id: 'a1',
  space_id: 's1',
  feature_key: 'space_qr',
  quantity: 51,
  source_kind: 'mix',
  stripe_subscription_id: 'sub_1',
  source_event_id: 'evt_1',
  version: 1,
  effective_from: '2027-02-01T00:00:00.000Z',
  effective_to: null,
  period_start: null,
  period_end: null,
  billing_interval: 'month',
  plan_code: null,
  closed_at: null,
  closed_by_event_id: null,
  ...over,
})

beforeEach(() => {
  state.rows = []
  state.error = null
  state.throws = false
  state.calls = []
})

describe('reading the current allocation', () => {
  it('answers the purchased quantity for one meter, asking only for that Space, meter and moment', async () => {
    state.rows = [row(), row({ id: 'a2', feature_key: 'space_crm', quantity: 9_000 }), row({ id: 'a3', space_id: 'other', quantity: 999 })]
    expect(await purchasedAllowance('s1', 'space_qr', { atMs: NOW })).toBe(51)
    expect(state.calls[0]).toEqual({
      table: 'space_plan_allocations',
      filters: [
        ['eq', 'space_id', 's1'],
        ['eq', 'feature_key', 'space_qr'],
        ['lte', 'effective_from', '2027-03-01T00:00:00.000Z'],
        ['or', 'effective_to.is.null,effective_to.gt.2027-03-01T00:00:00.000Z', ''],
      ],
    })
  })

  it('NEVER STACKED: a mix row and an add-on row for one meter answer the larger', async () => {
    state.rows = [row({ quantity: 51 }), row({ id: 'a2', quantity: 25, source_kind: 'addon' })]
    expect(await purchasedAllowance('s1', 'space_qr', { atMs: NOW })).toBe(51)
    expect(await purchasedAllowances('s1', { atMs: NOW })).toEqual({ space_qr: 51 })
  })

  it('a row outside its dates does not count, even if the database returned it', async () => {
    state.rows = [
      row({ id: 'ended', quantity: 500, effective_to: '2027-02-15T00:00:00.000Z' }),
      row({ id: 'future', quantity: 900, effective_from: '2027-04-01T00:00:00.000Z' }),
      row({ id: 'ends-now', quantity: 700, effective_to: '2027-03-01T00:00:00.000Z' }),
      row({ id: 'live', quantity: 12, effective_to: '2027-03-02T00:00:00.000Z' }),
    ]
    expect(await purchasedAllowance('s1', 'space_qr', { atMs: NOW })).toBe(12)
  })

  it('no row is null, not 0: "bought none" and "bought zero" are different answers', async () => {
    expect(await purchasedAllowance('s1', 'space_qr', { atMs: NOW })).toBeNull()
    state.rows = [row({ quantity: 0 })]
    expect(await purchasedAllowance('s1', 'space_qr', { atMs: NOW })).toBe(0)
  })

  it('a key that can never be bought answers null with no database read', async () => {
    expect(await purchasedAllowance('s1', 'space_email', { atMs: NOW })).toBeNull()
    expect(state.calls).toHaveLength(0)
  })

  it('maps a row to its camelCased shape', async () => {
    state.rows = [row({ period_end: '2027-03-01T00:00:00.000Z', plan_code: 'v3|s|99|m|125.125.125.125.125.125.125.125||qr' })]
    expect((await currentSpaceAllocations('s1', { atMs: NOW }))[0]).toMatchObject({
      spaceId: 's1', featureKey: 'space_qr', quantity: 51, sourceKind: 'mix', stripeSubscriptionId: 'sub_1',
      sourceEventId: 'evt_1', version: 1, effectiveTo: null, billingInterval: 'month', periodEnd: '2027-03-01T00:00:00.000Z',
    })
  })
})

describe('🔴 fail-safe: a failed read is "no allocation", never an error', () => {
  it('a PostgREST error answers nothing', async () => {
    state.rows = [row()]
    state.error = { message: 'relation "space_plan_allocations" does not exist', code: '42P01' }
    expect(await purchasedAllowance('s1', 'space_qr')).toBeNull()
    expect(await purchasedAllowances('s1')).toEqual({})
    expect(await currentSpaceAllocations('s1')).toEqual([])
    expect(await spaceAllocationHistory('s1', 'space_qr')).toEqual([])
  })

  it('a client that throws answers nothing', async () => {
    state.throws = true
    await expect(purchasedAllowance('s1', 'space_qr')).resolves.toBeNull()
    await expect(purchasedAllowances('s1')).resolves.toEqual({})
    await expect(spaceAllocationHistory('s1', 'space_qr')).resolves.toEqual([])
  })

  it('a blank Space id answers nothing with no read', async () => {
    expect(await purchasedAllowances('  ')).toEqual({})
    expect(state.calls).toHaveLength(0)
  })
})

describe('the pure helpers', () => {
  it('highestQuantityByFeature takes the largest and ignores junk', () => {
    expect(
      highestQuantityByFeature([
        { featureKey: 'a', quantity: 3 },
        { featureKey: 'a', quantity: 9 },
        { featureKey: 'a', quantity: Number.NaN },
        { featureKey: 'b', quantity: -1 },
        { featureKey: 'c', quantity: 0 },
      ]),
    ).toEqual({ a: 9, c: 0 })
  })

  it('allocationCurrentAt: from is inclusive, to is exclusive, a bad date is not current', () => {
    const at = Date.parse('2027-03-01T00:00:00.000Z')
    expect(allocationCurrentAt({ effectiveFrom: '2027-03-01T00:00:00.000Z', effectiveTo: null }, at)).toBe(true)
    expect(allocationCurrentAt({ effectiveFrom: '2027-02-01T00:00:00.000Z', effectiveTo: '2027-03-01T00:00:00.000Z' }, at)).toBe(false)
    expect(allocationCurrentAt({ effectiveFrom: 'nonsense', effectiveTo: null }, at)).toBe(false)
    expect(allocationCurrentAt({ effectiveFrom: '2027-02-01T00:00:00.000Z', effectiveTo: 'nonsense' }, at)).toBe(false)
  })
})
