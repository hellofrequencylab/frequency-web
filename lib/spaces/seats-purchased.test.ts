// Seats bought in a plan mix, read through the real ledger reader (lib/pricing/allocations.ts).
import { beforeEach, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  live: true, plan: 'business' as string, seatQuantity: 0, used: 0,
  ledger: [] as Record<string, unknown>[], ledgerError: null as unknown,
}))
vi.mock('@/lib/pricing/settings', () => ({ featureGatesLive: async () => h.live }))
vi.mock('@/lib/pricing/space-allowance', () => ({ spaceLimitsWaived: async () => false }))
vi.mock('@/lib/collective/member-spaces-store', () => ({ inheritedSpacePlan: async (_id: string, plan: string) => plan }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const filters: [string, unknown][] = []
      const q = {
        select: () => q, lte: () => q, or: () => q,
        eq: (k: string, v: unknown) => { filters.push([k, v]); return q },
        in: async () => ({ count: h.used, error: null }),
        maybeSingle: async () => ({ data: { plan: h.plan, seat_quantity: h.seatQuantity }, error: null }),
        then: (done: (r: unknown) => unknown) => Promise.resolve({
          data: h.ledgerError ? null : h.ledger.filter((r) => filters.every(([k, v]) => r[k] === v)),
          error: h.ledgerError,
        }).then(done),
      }
      if (!['spaces', 'space_members', 'space_plan_allocations'].includes(table)) throw new Error(table)
      return q
    },
  }),
}))
import { baseSeatAllowance, checkSeatForOperatorInvite, getSeatUsage } from './seats'

const bought = (quantity: number, over: Record<string, unknown> = {}) => ({
  space_id: 's1', feature_key: 'space_team', quantity, source_kind: 'mix',
  effective_from: '2020-01-01T00:00:00Z', effective_to: null, ...over,
})
const base = baseSeatAllowance('business')
beforeEach(() => Object.assign(h, { live: true, seatQuantity: 0, used: base, ledger: [], ledgerError: null }))

it('lets a Space that bought ten seats fill ten, and refuses the eleventh', async () => {
  h.ledger = [bought(10)]
  h.used = 9
  expect(await checkSeatForOperatorInvite('s1', 'editor')).toMatchObject({ allowed: true, enforcedLimit: 10 })
  h.used = 10
  expect(await checkSeatForOperatorInvite('s1', 'editor')).toMatchObject({ allowed: false, reason: expect.stringContaining('all 10') })
})

it('takes the higher figure and never adds the two', async () => {
  h.seatQuantity = 6
  h.ledger = [bought(4)]
  expect((await getSeatUsage('s1')).licensed).toBe(base + 6)
  h.ledger = [bought(20), bought(12)]
  expect(await getSeatUsage('s1')).toMatchObject({ licensed: 20, purchased: 20 })
})

it('ignores a lapsed purchase, another Space and another meter', async () => {
  h.ledger = [bought(10, { effective_to: '2021-01-01T00:00:00Z' }), bought(10, { space_id: 's2' }), bought(10, { feature_key: 'space_qr' })]
  const usage = await getSeatUsage('s1')
  expect(usage.licensed).toBe(base)
  expect(usage).not.toHaveProperty('purchased')
  expect((await checkSeatForOperatorInvite('s1', 'admin')).allowed).toBe(false)
})

it('keeps the plan’s own seats when the ledger cannot be read', async () => {
  h.ledgerError = { message: 'offline' }
  expect((await getSeatUsage('s1')).licensed).toBe(base)
})

it('stops nobody before the feature gates are live', async () => {
  h.live = false
  h.used = 500
  h.ledger = [bought(3)]
  const check = await checkSeatForOperatorInvite('s1', 'admin')
  expect(check.allowed).toBe(true)
  expect(check.enforcedLimit).toBeUndefined()
})
