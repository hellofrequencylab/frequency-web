// A member whose paid access ended (a refund) and came back (a later order) keeps the week they had
// reached. The refund removes the seat and the next grant makes a new one, so without a repair the
// week count starts again from the restore time and weeks the member had open close on them.
//
// MOCKED: the database is an in-memory stand-in with two rows per member (the seat and the access
// record) and a grant that behaves like Path A's grant_paid_commerce_journey. The clock is vitest's.
// The same statements run on real PostgreSQL in test/local-db/journeys_access_progress.py.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isPhaseUnlocked } from '@/lib/journeys/schedule'

type Seat = { profile_id: string; plan_id: string; run_id: string | null; order_id: string | null; started_at: string; completed_at: string | null }
type Access = { profile_id: string; plan_id: string; active: boolean; adopted_at: string; order_id: string | null }

const state = vi.hoisted(() => ({
  seats: [] as Seat[],
  access: [] as Access[],
  paidOrders: new Set<string>(),
  writes: [] as string[],
  failNextSeatUpdate: false,
}))

vi.mock('@/lib/practices', () => ({ adoptPracticesForJourney: vi.fn(async () => {}) }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    // Path A's grant, reduced to what it does to the two rows: a seat is inserted with the order
    // when none exists, and the access record is made or switched back on. It never moves a start.
    rpc: async (_name: string, args: { _order: string; _plan: string; _profile: string }) => {
      if (!state.paidOrders.has(args._order)) return { data: { state: 'refused' }, error: null }
      const now = new Date().toISOString()
      let seat = state.seats.find((s) => s.profile_id === args._profile && s.plan_id === args._plan && s.run_id === null)
      if (!seat) {
        seat = { profile_id: args._profile, plan_id: args._plan, run_id: null, order_id: args._order, started_at: now, completed_at: null }
        state.seats.push(seat)
      }
      const access = state.access.find((a) => a.profile_id === args._profile && a.plan_id === args._plan)
      if (!access) state.access.push({ profile_id: args._profile, plan_id: args._plan, active: true, adopted_at: now, order_id: seat.order_id })
      else if (!access.active) Object.assign(access, { active: true, order_id: seat.order_id })
      return { data: { state: 'granted', new_adoption: false }, error: null }
    },
    from(table: string) {
      const filters: Array<(row: Record<string, unknown>) => boolean> = []
      let patch: Record<string, unknown> | null = null
      const rows = (): Record<string, unknown>[] =>
        ((table === 'journey_enrollments' ? state.seats : table === 'journey_plan_adoptions' ? state.access : []) as unknown as Record<string, unknown>[]).filter((r) => filters.every((f) => f(r)))
      const run = () => {
        if (patch) {
          state.writes.push(`${table}:update`)
          if (table === 'journey_enrollments' && state.failNextSeatUpdate) {
            state.failNextSeatUpdate = false
            return { data: null, error: { message: 'the seat could not be written' } }
          }
          for (const row of rows()) Object.assign(row, patch)
          return { data: null, error: null }
        }
        if (table === 'journey_plans') return { data: { drip_interval_days: 7, adopt_count: 0, author_id: null }, error: null }
        if (table === 'journey_plan_items') return { data: [], error: null }
        return { data: rows()[0] ?? null, error: null }
      }
      const builder = {
        select: () => builder,
        update: (values: Record<string, unknown>) => { patch = values; return builder },
        eq: (column: string, value: unknown) => { filters.push((r) => r[column] === value); return builder },
        is: (column: string, value: unknown) => { filters.push((r) => (r[column] ?? null) === value); return builder },
        gt: (column: string, value: string) => { filters.push((r) => Date.parse(String(r[column])) > Date.parse(value)); return builder },
        maybeSingle: async () => run(),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(run()).then(resolve),
      }
      return builder
    },
  }),
}))

import { adoptPlan } from './journey-plans'

const DAY = 86_400_000
const BOUGHT = new Date('2027-03-01T09:00:00.000Z')
const seatOf = (profile = 'member') => state.seats.find((s) => s.profile_id === profile && s.plan_id === 'journey' && s.run_id === null)
/** Path A's refund, reduced the same way: the access goes off and the unfinished seat is removed. */
function refund(order: string) {
  state.paidOrders.delete(order)
  for (const a of state.access) if (a.order_id === order) a.active = false
  state.seats = state.seats.filter((s) => !(s.order_id === order && s.completed_at === null))
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(BOUGHT)
  state.seats = []
  state.access = []
  state.paidOrders = new Set(['order-1', 'order-2'])
  state.writes = []
  state.failNextSeatUpdate = false
})
afterEach(() => vi.useRealTimers())

describe('a paid seat that is restored keeps its first start', () => {
  it('a first purchase starts today and moves nothing', async () => {
    await adoptPlan('member', 'journey', { paidOrderId: 'order-1' })
    expect(seatOf()?.started_at).toBe(BOUGHT.toISOString())
    expect(state.writes).toEqual([])
  })

  it('a refund and a new order three weeks later leave the member in week four, not week one', async () => {
    await adoptPlan('member', 'journey', { paidOrderId: 'order-1' })
    vi.setSystemTime(BOUGHT.getTime() + 20 * DAY)
    refund('order-1')
    expect(seatOf()).toBeUndefined()

    vi.setSystemTime(BOUGHT.getTime() + 21 * DAY)
    await adoptPlan('member', 'journey', { paidOrderId: 'order-2' })

    const seat = seatOf()
    expect(seat?.order_id).toBe('order-2')
    expect(seat?.started_at).toBe(BOUGHT.toISOString())
    // The weeks the member had reached are open at once (a Journey that opens a week at a time).
    expect(isPhaseUnlocked(new Date(seat!.started_at), 3, 7, new Date())).toBe(true)
    expect(isPhaseUnlocked(new Date(seat!.started_at), 4, 7, new Date())).toBe(false)
  })

  it('a second delivery of the same restore changes nothing more', async () => {
    await adoptPlan('member', 'journey', { paidOrderId: 'order-1' })
    refund('order-1')
    vi.setSystemTime(BOUGHT.getTime() + 21 * DAY)
    await adoptPlan('member', 'journey', { paidOrderId: 'order-2' })
    const writes = state.writes.length
    vi.setSystemTime(BOUGHT.getTime() + 22 * DAY)
    await adoptPlan('member', 'journey', { paidOrderId: 'order-2' })
    expect(seatOf()?.started_at).toBe(BOUGHT.toISOString())
    expect(state.writes.length).toBe(writes)
  })

  it('a failed repair is reported, and the retry repairs it', async () => {
    await adoptPlan('member', 'journey', { paidOrderId: 'order-1' })
    refund('order-1')
    vi.setSystemTime(BOUGHT.getTime() + 21 * DAY)
    state.failNextSeatUpdate = true
    await expect(adoptPlan('member', 'journey', { paidOrderId: 'order-2' })).rejects.toMatchObject({ message: 'the seat could not be written' })
    expect(seatOf()?.started_at).not.toBe(BOUGHT.toISOString())
    await adoptPlan('member', 'journey', { paidOrderId: 'order-2' })
    expect(seatOf()?.started_at).toBe(BOUGHT.toISOString())
  })

  it('a seat the order did not make is left alone', async () => {
    // The member joined free long ago, left, and started again by choice ten days ago. A paid order
    // arriving now meets that seat; it is not this order's seat, so its start stays where it is.
    const startedAgain = new Date(BOUGHT.getTime() - 10 * DAY).toISOString()
    state.access.push({ profile_id: 'member', plan_id: 'journey', active: true, adopted_at: new Date(BOUGHT.getTime() - 90 * DAY).toISOString(), order_id: null })
    state.seats.push({ profile_id: 'member', plan_id: 'journey', run_id: null, order_id: null, started_at: startedAgain, completed_at: null })
    await adoptPlan('member', 'journey', { paidOrderId: 'order-1' })
    expect(seatOf()?.started_at).toBe(startedAgain)
    expect(state.writes).toEqual([])
  })

  it("another member's seat on the same Journey is not moved", async () => {
    await adoptPlan('member', 'journey', { paidOrderId: 'order-1' })
    refund('order-1')
    vi.setSystemTime(BOUGHT.getTime() + 21 * DAY)
    state.paidOrders.add('order-3')
    await adoptPlan('other', 'journey', { paidOrderId: 'order-3' })
    await adoptPlan('member', 'journey', { paidOrderId: 'order-2' })
    expect(seatOf('other')?.started_at).toBe(new Date(BOUGHT.getTime() + 21 * DAY).toISOString())
    expect(seatOf()?.started_at).toBe(BOUGHT.toISOString())
  })
})
