// ONE CATCH-UP NOTICE AFTER A SEAT COMES BACK, NEVER ONE PER WEEK THAT OPENED MEANWHILE.
//
// Two ways a seat comes back, both on a CONTROLLED CLOCK (vi.setSystemTime, no real waiting):
//
//   1. A PAID seat. The refund deletes the seat row; buying again writes a new one and
//      lib/journey-plans.ts puts its start date back to the member's first day. The new seat has no
//      notice history, so every week that opened since the first day is due at once.
//   2. A MEMBERSHIP seat. The seat row stays while the membership is cancelled; the lesson door is
//      what closes (lib/journeys/access-boundaries.ts). The runner must stay quiet while the door is
//      closed, and say one thing when it opens again.
//
// MOCKED: the database (an in-memory table fake that keeps the ledger's unique
// enrolment-and-week rule), the Space read, and the push sender. The MAIL SINK is the fake
// notifications table plus the recorded push calls: nothing leaves the process.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const t = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, pushes: [] as { profile: string; tag: string }[], seq: 0, space: { id: 'space-1', status: 'active' } }))

function query(table: string) {
  const tests: Array<(r: Row) => boolean> = []
  let patch: Row | null = null
  let fresh: Row[] | null = null
  const all = () => (t.tables[table] ??= [])
  const rows = () => all().filter((r) => tests.every((f) => f(r)))
  const settle = () => {
    if (patch) for (const r of rows()) Object.assign(r, patch)
    const data = fresh ?? rows()
    return { data, error: null, count: data.length }
  }
  const api = {
    select: () => api,
    order: () => api,
    range: () => api,
    limit: () => api,
    eq: (c: string, v: unknown) => (tests.push((r) => r[c] === v), api),
    neq: (c: string, v: unknown) => (tests.push((r) => r[c] !== v), api),
    in: (c: string, v: unknown[]) => (tests.push((r) => v.includes(r[c])), api),
    is: (c: string, v: unknown) => (tests.push((r) => (r[c] ?? null) === v), api),
    insert: (row: Row) => (all().push({ id: `${table}-${++t.seq}`, ...row }), api),
    update: (p: Row) => ((patch = p), api),
    // The ledger's unique (enrollment_id, phase_index) with ignore-duplicates: only new rows come back.
    upsert: (incoming: Row[]) => {
      fresh = []
      for (const row of incoming) {
        if (all().some((r) => r.enrollment_id === row.enrollment_id && r.phase_index === row.phase_index)) continue
        const kept = { id: `${table}-${++t.seq}`, ...row }
        all().push(kept)
        fresh.push(kept)
      }
      return api
    },
    maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
    then: (resolve: (r: unknown) => unknown) => Promise.resolve(settle()).then(resolve),
  }
  return api
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (table: string) => query(table) }) }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async (id: string) => (id === t.space.id ? t.space : null) }))
vi.mock('@/lib/push', () => ({ sendPushToProfile: async (profile: string, p: { tag: string }) => (t.pushes.push({ profile, tag: p.tag }), 1) }))
vi.mock('@/lib/comms/send-gate', () => ({ resolveSendGate: async () => ({ allowed: true }) }))
vi.mock('@/lib/log', () => ({ log: { info: () => {}, error: () => {} }, briefError: (e: unknown) => String(e) }))

import { runDueJourneyDripSends } from './drip-sends'

const MEMBER = 'local-member'
const FIRST_DAY = Date.parse('2026-01-05T09:00:00Z')
const onDay = (n: number) => vi.setSystemTime(new Date(FIRST_DAY + n * 86_400_000 + 3_600_000))
const notices = () => (t.tables.notifications ?? []).map((n) => String(n.body))
const ledger = () => (t.tables.journey_drip_sends ?? []).map((r) => `${r.phase_index}:${r.status}`).sort()

function seed(plan: Row = {}) {
  t.seq = 0
  t.pushes = []
  t.space = { id: 'space-1', status: 'active' }
  t.tables = {
    journey_plans: [{ id: 'plan-1', slug: 'first-light', title: 'First Light', drip_interval_days: 7, visibility: 'public', author_id: 'sample-author', space_id: null, space_tier_id: null, category: null, ...plan }],
    journey_plan_items: [0, 1, 2, 3, 4].map((i) => ({ plan_id: 'plan-1', block_type: 'phase', title: `Week ${i + 1}`, sort_order: i })),
    journey_enrollments: [],
    journey_plan_adoptions: [],
    space_memberships: [],
    journey_runs: [],
    journey_drip_sends: [],
    notifications: [],
  }
}
const seat = (id: string, over: Row = {}) => ({ id, profile_id: MEMBER, plan_id: 'plan-1', run_id: null, completed_at: null, started_at: new Date(FIRST_DAY).toISOString(), ...over })

beforeEach(() => { vi.useFakeTimers(); seed() })
afterEach(() => vi.useRealTimers())

describe('a paid seat that was refunded and bought again', () => {
  it('sends one notice for the newest open week, then one per week after that', async () => {
    // Day 7: the first seat hears about Week 2.
    t.tables.journey_enrollments = [seat('seat-first', { order_id: 'order-1' })]
    onDay(7)
    expect((await runDueJourneyDripSends()).sent).toBe(1)

    // Day 8: refunded. The refund deletes the seat, and its notice history goes with it.
    t.tables.journey_enrollments = []
    t.tables.journey_drip_sends = []
    onDay(14)
    expect((await runDueJourneyDripSends()).sent).toBe(0)

    // Day 22: bought again. A NEW seat row, start date put back to the first day: Weeks 2, 3 and 4
    // are all open and none has a ledger row.
    t.tables.journey_enrollments = [seat('seat-restored', { order_id: 'order-2' })]
    onDay(22)
    const back = await runDueJourneyDripSends()
    expect(back).toMatchObject({ due: 1, claimed: 1, sent: 1, skipped: 2 })
    expect(notices().slice(1)).toEqual(['Week 3 is complete. Week 4 is now open in First Light; this week\'s practices take its place.'])
    expect(ledger()).toEqual(['1:skipped', '2:skipped', '3:sent'])

    // The hourly pass runs again and again that week: nothing more.
    for (const day of [22, 23, 27]) { onDay(day); expect((await runDueJourneyDripSends()).sent).toBe(0) }
    expect(notices()).toHaveLength(2)

    // Day 28: Week 5 opens on schedule and is announced once.
    onDay(28)
    expect((await runDueJourneyDripSends()).sent).toBe(1)
    onDay(40)
    expect((await runDueJourneyDripSends()).sent).toBe(0)
    expect(notices()).toHaveLength(3)
    expect(t.pushes.map((p) => p.tag)).toEqual(['journey-drip-seat-first-1', 'journey-drip-seat-restored-3', 'journey-drip-seat-restored-4'])
  })
})

describe('a membership seat whose membership lapsed and came back', () => {
  const gated = { space_id: 'space-1', space_tier_id: 'tier-gold' }
  const membership = (status: string) => { t.tables.space_memberships = [{ space_id: 'space-1', member_profile_id: MEMBER, tier_id: 'tier-gold', status }] }
  beforeEach(() => {
    seed(gated)
    t.tables.journey_enrollments = [seat('seat-1')]
    t.tables.journey_plan_adoptions = [{ profile_id: MEMBER, plan_id: 'plan-1', active: true, order_id: null }]
    membership('active')
  })

  it('says nothing while the door is closed, and writes no ledger row that would swallow the catch-up', async () => {
    onDay(7)
    expect((await runDueJourneyDripSends()).sent).toBe(1)
    membership('cancelled')
    for (const day of [14, 15, 21]) { onDay(day); expect(await runDueJourneyDripSends()).toMatchObject({ claimed: 0, sent: 0, skipped: 0 }) }
    expect(notices()).toHaveLength(1)
    expect(ledger()).toEqual(['1:sent'])
    expect(t.pushes).toHaveLength(1)
  })

  it('sends exactly one catch-up notice when the membership returns', async () => {
    onDay(7)
    await runDueJourneyDripSends()
    membership('cancelled')
    for (const day of [14, 21]) { onDay(day); await runDueJourneyDripSends() }
    membership('active')
    onDay(23)
    expect(await runDueJourneyDripSends()).toMatchObject({ claimed: 1, sent: 1, skipped: 1 })
    onDay(24)
    expect((await runDueJourneyDripSends()).sent).toBe(0)
    expect(notices()).toHaveLength(2)
    expect(notices()[1]).toContain('Week 4 is now open')
    expect(ledger()).toEqual(['1:sent', '2:skipped', '3:sent'])
  })

  it('stays quiet while the Space is suspended', async () => {
    t.space = { id: 'space-1', status: 'suspended' }
    onDay(15)
    expect((await runDueJourneyDripSends()).sent).toBe(0)
    expect(ledger()).toEqual([])
    t.space = { id: 'space-1', status: 'active' }
    expect(await runDueJourneyDripSends()).toMatchObject({ sent: 1, skipped: 1 })
  })

  it('a seat bought with an order keeps its notices when the membership lapses', async () => {
    t.tables.journey_plan_adoptions = [{ profile_id: MEMBER, plan_id: 'plan-1', active: true, order_id: 'order-1' }]
    membership('cancelled')
    onDay(7)
    expect((await runDueJourneyDripSends()).sent).toBe(1)
  })
})
