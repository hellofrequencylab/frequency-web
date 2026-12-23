import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'

// Phase 5 (ADR-811 §A): spaceEarningsSummary splits settled earnings into the slice the NETWORK sourced
// (source='network') vs the operator's own bookings. The contract that carries the promise: an order that
// is NOT explicitly 'network' (null / 'self' / anything else) NEVER counts toward the network figure, so
// the receipt can never overstate what we earned on. We mock the admin client's query chain with an
// in-memory row set.

let failTable: string | null = null
let readsByTable: Record<string, number> = {}
let rows: Record<string, unknown>[] = []
/** Ticket rows, and the events they hang off, for the LIVE-375 arm. Empty by default so every test
 *  written before tickets existed reads exactly as it did. */
let ticketRows: Record<string, unknown>[] = []
let eventRows: Record<string, unknown>[] = []
/** Gift rows for the LIVE-431 arm. Empty by default so every test written before donations
 *  folded in still reads as it did. */
let donationRows: Record<string, unknown>[] = []

// 🔴 THE MOCK IS TABLE-AWARE, and it has to be. It used to return the SAME seeded rows to every
// query, which was harmless while this module read one table and silently wrong the moment it read
// three: the events lookup and the ticket read would each have been handed the commerce_orders rows,
// and the assertions would have passed on numbers that came from the wrong place entirely.
// LIVE-431 adds a fourth table. Same rule.
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => {
    let table = ''
    let range: [number, number] | null = null
    let after: string | null = null
    const chain: Record<string, unknown> = {
      from: (t: string) => {
        table = t
        return chain
      },
      select: () => chain,
      eq: () => chain,
      neq: () => chain,
      gte: () => chain,
      gt: (_column: string, value: string) => { after = value; return chain },
      or: () => chain,
      in: () => chain,
      not: () => chain,
      order: () => chain,
      limit: () => chain,
      range: (from: number, to: number) => { range = [from, to]; return chain },
      then: (resolve: (v: { data: Record<string, unknown>[]; error: { message: string } | null }) => unknown) => {
        // The split-share arm (LIVE-624) reads the transfer ledger; none here, so every figure below
        // reads as it did. lib/commerce/orders-split.test.ts owns that arm.
        readsByTable[table] = (readsByTable[table] ?? 0) + 1
        const byTable: Record<string, Record<string, unknown>[]> = {
          commerce_order_transfers: [],
          event_tickets: ticketRows,
          events: eventRows,
          space_donations: donationRows,
        }
        const raw = byTable[table] ?? rows
        const data = raw.map((row, index) => ({ id: `${table}-${String(index).padStart(6, '0')}`, ...row })).filter(row => after === null || row.id > after)
        return Promise.resolve(resolve({ data: range ? data.slice(range[0], range[1] + 1) : data, error: table === failTable ? { message: 'offline' } : null }))
      },
    }
    return chain
  },
}))

import { spaceEarningsSummary, spaceEarningsWindows, readCompleteSpaceEarnings } from './orders'

beforeEach(() => {
  failTable = null
  readsByTable = {}
  rows = []
  ticketRows = []
  donationRows = []
  // One event, so the ticket arm gets past its "no events, nothing to sum" early return whenever a
  // test seeds tickets. Tests that seed none are unaffected either way.
  eventRows = [{ id: 'event-1' }]
})

describe('spaceEarningsSummary — network-sourced split', () => {
  it('splits settled gross + fee into the network-sourced slice, self orders excluded', async () => {
    rows = [
      // A self booking: counts toward gross, NOT toward network.
      { amount_cents: 10000, platform_fee_cents: 0, status: 'paid', source: 'self' },
      // A network-sourced sale: counts toward gross AND the network slice.
      { amount_cents: 5000, platform_fee_cents: 500, status: 'fulfilled', source: 'network' },
      // A second network-sourced sale.
      { amount_cents: 2000, platform_fee_cents: 200, status: 'paid', source: 'network' },
      // A refund: refunded total only, never gross/network.
      { amount_cents: 3000, platform_fee_cents: 0, status: 'refunded', source: 'network' },
    ]
    const e = await spaceEarningsSummary('space-1', 30)
    expect(e.grossCents).toBe(17000) // 10000 + 5000 + 2000
    expect(e.feeCents).toBe(700) // 0 + 500 + 200
    expect(e.netCents).toBe(16300)
    expect(e.refundedCents).toBe(3000)
    expect(e.orderCount).toBe(4)
    // The network slice: only the two source='network' settled orders.
    expect(e.networkGrossCents).toBe(7000)
    expect(e.networkFeeCents).toBe(700)
    expect(e.networkOrderCount).toBe(2)
  })

  it('a null / missing / unrecognized source never counts as network (default-safe to self)', async () => {
    rows = [
      { amount_cents: 4000, platform_fee_cents: 0, status: 'paid', source: null },
      { amount_cents: 4000, platform_fee_cents: 0, status: 'paid' }, // no source key
      { amount_cents: 4000, platform_fee_cents: 0, status: 'paid', source: 'nonsense' },
    ]
    const e = await spaceEarningsSummary('space-1')
    expect(e.grossCents).toBe(12000)
    expect(e.networkGrossCents).toBe(0)
    expect(e.networkOrderCount).toBe(0)
  })

  it('no space id → all zeros (fail-safe)', async () => {
    const e = await spaceEarningsSummary('')
    expect(e).toEqual({
      grossCents: 0,
      feeCents: 0,
      netCents: 0,
      refundedCents: 0,
      orderCount: 0,
      networkGrossCents: 0,
      networkFeeCents: 0,
      networkOrderCount: 0,
    })
  })
})

// LIVE-160 — a PARTIAL refund (SCAN-572) keeps the order's settled status and records the amounts in
// commerce_orders.metadata.refund, so a summary that reads `status` alone counts a half-refunded order
// at FULL gross. The fee is netted by the same share Stripe refunds the application fee at, which is
// the same share recordPartialCommerceRefund reverses in the ledger — so the widget and the ledger
// agree instead of drifting by the refunded slice.
describe('spaceEarningsSummary — partially refunded orders (LIVE-160)', () => {
  const partial = (refundedCents: number) => ({
    refund: { kind: 'partial', refunded_cents: refundedCents, retained_cents: 0, revenue_reversed_cents: 0 },
  })

  it('nets the refunded share out of gross, fee and net, and counts it as refunded', async () => {
    rows = [
      // A $100 sale at a 10% fee, half refunded: $50 of gross stands and $5 of fee with it.
      { amount_cents: 10000, platform_fee_cents: 1000, status: 'paid', source: 'self', metadata: partial(5000) },
    ]
    const e = await spaceEarningsSummary('space-1')
    expect(e.grossCents).toBe(5000)
    expect(e.feeCents).toBe(500)
    expect(e.netCents).toBe(4500)
    expect(e.refundedCents).toBe(5000)
    // The sale still happened: it stays one order in the count.
    expect(e.orderCount).toBe(1)
  })

  it('nets the network slice too, so the honest receipt is not overstated either', async () => {
    rows = [
      { amount_cents: 10000, platform_fee_cents: 1000, status: 'fulfilled', source: 'network', metadata: partial(2500) },
    ]
    const e = await spaceEarningsSummary('space-1')
    expect(e.networkGrossCents).toBe(7500)
    expect(e.networkFeeCents).toBe(750)
    expect(e.networkOrderCount).toBe(1)
    expect(e.grossCents).toBe(7500)
  })

  it('adds partial refunds to the same refunded total as fully refunded orders', async () => {
    rows = [
      { amount_cents: 10000, platform_fee_cents: 0, status: 'paid', source: 'self', metadata: partial(2000) },
      { amount_cents: 3000, platform_fee_cents: 0, status: 'refunded', source: 'self' },
    ]
    const e = await spaceEarningsSummary('space-1')
    expect(e.refundedCents).toBe(5000)
    expect(e.grossCents).toBe(8000)
  })

  it('ignores metadata that is not a well-formed partial record', async () => {
    rows = [
      { amount_cents: 10000, platform_fee_cents: 0, status: 'paid', source: 'self', metadata: null },
      { amount_cents: 10000, platform_fee_cents: 0, status: 'paid', source: 'self', metadata: {} },
      { amount_cents: 10000, platform_fee_cents: 0, status: 'paid', source: 'self', metadata: { refund: { kind: 'full' } } },
      {
        amount_cents: 10000,
        platform_fee_cents: 0,
        status: 'paid',
        source: 'self',
        metadata: { refund: { kind: 'partial', refunded_cents: 'oops' } },
      },
    ]
    const e = await spaceEarningsSummary('space-1')
    expect(e.grossCents).toBe(40000)
    expect(e.refundedCents).toBe(0)
  })

  it('never lets a malformed over-refund drive gross negative', async () => {
    rows = [{ amount_cents: 10000, platform_fee_cents: 1000, status: 'paid', source: 'self', metadata: partial(99999) }]
    const e = await spaceEarningsSummary('space-1')
    expect(e.grossCents).toBe(0)
    expect(e.feeCents).toBe(0)
    expect(e.refundedCents).toBe(10000)
  })
})

// ── LIVE-375: ticket sales are earnings too ──────────────────────────────────────────────────────
//
// The defect this pins: spaceEarningsSummary read `commerce_orders` and nothing else, while an event
// ticket sale writes `event_tickets`. A Space that had sold tickets read $0.00 under a line that
// said "No sales yet" — measured against production, where commerce_orders held zero rows platform
// wide and a Space had a succeeded $44.00 ticket.
describe('spaceEarningsSummary — event ticket sales (LIVE-375)', () => {
  it('🔴 counts a succeeded ticket when there is no commerce order at all', async () => {
    // Exactly the production shape that produced the report.
    rows = []
    ticketRows = [{ amount_cents: 4400, platform_fee_cents: 132, status: 'succeeded', refunded_at: null }]
    const e = await spaceEarningsSummary('space-1', 30)
    expect(e.grossCents, 'the sale must reach gross; this is the $0.00 the owner saw').toBe(4400)
    expect(e.feeCents).toBe(132)
    expect(e.netCents).toBe(4268)
    expect(e.orderCount).toBe(1)
  })

  it('adds ticket earnings to commerce earnings rather than replacing them', async () => {
    rows = [{ amount_cents: 10000, platform_fee_cents: 1000, status: 'paid', source: 'self' }]
    ticketRows = [{ amount_cents: 4400, platform_fee_cents: 132, status: 'succeeded', refunded_at: null }]
    const e = await spaceEarningsSummary('space-1', 30)
    expect(e.grossCents).toBe(14400)
    expect(e.feeCents).toBe(1132)
    expect(e.netCents).toBe(13268)
    expect(e.orderCount).toBe(2)
  })

  it('a refunded ticket moves to refunded and never to gross', async () => {
    ticketRows = [
      { amount_cents: 4400, platform_fee_cents: 132, status: 'succeeded', refunded_at: null },
      { amount_cents: 2200, platform_fee_cents: 66, status: 'refunded', refunded_at: '2026-09-16T00:00:00Z' },
      // A hand-repaired row: the stamp alone is enough, so it cannot be counted as revenue.
      { amount_cents: 1100, platform_fee_cents: 33, status: 'succeeded', refunded_at: '2026-09-16T00:00:00Z' },
    ]
    const e = await spaceEarningsSummary('space-1', 30)
    expect(e.grossCents).toBe(4400)
    expect(e.refundedCents).toBe(3300)
    expect(e.orderCount).toBe(3)
  })

  it('🔴 never adds a ticket to the NETWORK slice, because event_tickets has no source column', async () => {
    // Brand promise #4 is only provable while this number cannot be overstated. A ticket sale has no
    // honest claim to being network-sourced, so it must land in gross and in neither network figure.
    ticketRows = [{ amount_cents: 9900, platform_fee_cents: 990, status: 'succeeded', refunded_at: null }]
    const e = await spaceEarningsSummary('space-1', 30)
    expect(e.grossCents).toBe(9900)
    expect(e.networkGrossCents).toBe(0)
    expect(e.networkFeeCents).toBe(0)
    expect(e.networkOrderCount).toBe(0)
  })

  it('a Space with no events reads zero tickets without touching event_tickets', async () => {
    eventRows = []
    // Seeded, and must not be reached: with no events there is nothing to attribute them to.
    ticketRows = [{ amount_cents: 5000, platform_fee_cents: 500, status: 'succeeded', refunded_at: null }]
    const e = await spaceEarningsSummary('space-1', 30)
    expect(e.grossCents).toBe(0)
    expect(e.orderCount).toBe(0)
  })

  it('a pending or failed ticket is not revenue', async () => {
    ticketRows = [
      { amount_cents: 4400, platform_fee_cents: 132, status: 'pending', refunded_at: null },
      { amount_cents: 4400, platform_fee_cents: 132, status: 'failed', refunded_at: null },
    ]
    const e = await spaceEarningsSummary('space-1', 30)
    expect(e.grossCents).toBe(0)
    expect(e.orderCount).toBe(0)
  })
})

// ── LIVE-431: gifts to the Space fund are earnings too ───────────────────────────────────────────
//
// The leftover LIVE-375 left: spaceEarningsSummary grew a ticket arm and still did not read
// space_donations. A gift never writes commerce_orders. A Space whose only money was the fund
// still read $0.00 under "No sales yet".
describe('spaceEarningsSummary — Space fund gifts (LIVE-431)', () => {
  it('counts a succeeded gift when there is no commerce order and no ticket', async () => {
    donationRows = [{ amount_cents: 2500, platform_fee_cents: 0, status: 'succeeded', refunded_at: null, source: 'self' }]
    const e = await spaceEarningsSummary('space-1', 30)
    expect(e.grossCents, 'the gift must reach gross; this is the $0.00 the leftover named').toBe(2500)
    expect(e.feeCents).toBe(0)
    expect(e.netCents).toBe(2500)
    expect(e.orderCount).toBe(1)
    expect(e.networkGrossCents).toBe(0)
  })

  it('adds gifts to commerce and ticket earnings rather than replacing them', async () => {
    rows = [{ amount_cents: 10000, platform_fee_cents: 1000, status: 'paid', source: 'self' }]
    ticketRows = [{ amount_cents: 4400, platform_fee_cents: 132, status: 'succeeded', refunded_at: null }]
    donationRows = [{ amount_cents: 2500, platform_fee_cents: 0, status: 'succeeded', refunded_at: null, source: 'self' }]
    const e = await spaceEarningsSummary('space-1', 30)
    expect(e.grossCents).toBe(16900)
    expect(e.feeCents).toBe(1132)
    expect(e.netCents).toBe(15768)
    expect(e.orderCount).toBe(3)
  })

  it('a refunded gift moves to refunded and never to gross', async () => {
    donationRows = [
      { amount_cents: 2500, platform_fee_cents: 0, status: 'succeeded', refunded_at: null, source: 'self' },
      { amount_cents: 1500, platform_fee_cents: 0, status: 'refunded', refunded_at: '2026-09-20T00:00:00Z', source: 'self' },
      { amount_cents: 800, platform_fee_cents: 0, status: 'succeeded', refunded_at: '2026-09-20T00:00:00Z', source: 'self' },
    ]
    const e = await spaceEarningsSummary('space-1', 30)
    expect(e.grossCents).toBe(2500)
    expect(e.refundedCents).toBe(2300)
    expect(e.orderCount).toBe(3)
  })

  it('counts neither a gift nor a ticket while a bank holds its money, and counts it again once won', async () => {
    const held = '2026-12-20T00:00:00Z'
    ticketRows = [{ amount_cents: 4400, platform_fee_cents: 132, status: 'succeeded', refunded_at: null, disputed_at: held }]
    donationRows = [{ amount_cents: 2500, platform_fee_cents: 0, status: 'succeeded', refunded_at: null, disputed_at: held, source: 'network' }]
    expect(await spaceEarningsSummary('space-1', 30)).toMatchObject({ grossCents: 0, feeCents: 0, refundedCents: 0, networkGrossCents: 0 })
    ticketRows[0].disputed_at = null
    donationRows[0].disputed_at = null
    expect(await spaceEarningsSummary('space-1', 30)).toMatchObject({ grossCents: 6900, feeCents: 132, refundedCents: 0 })
  })

  it('a network-sourced gift lands in the network slice, because space_donations stores source', async () => {
    donationRows = [
      { amount_cents: 2500, platform_fee_cents: 0, status: 'succeeded', refunded_at: null, source: 'self' },
      { amount_cents: 4000, platform_fee_cents: 400, status: 'succeeded', refunded_at: null, source: 'network' },
      { amount_cents: 1000, platform_fee_cents: 100, status: 'succeeded', refunded_at: null, source: null },
    ]
    const e = await spaceEarningsSummary('space-1', 30)
    expect(e.grossCents).toBe(7500)
    expect(e.networkGrossCents).toBe(4000)
    expect(e.networkFeeCents).toBe(400)
    expect(e.networkOrderCount).toBe(1)
  })

  it('a pending or abandoned gift is not revenue', async () => {
    donationRows = [
      { amount_cents: 2500, platform_fee_cents: 0, status: 'pending', refunded_at: null, source: 'self' },
      { amount_cents: 2500, platform_fee_cents: 0, status: 'abandoned', refunded_at: null, source: 'self' },
    ]
    const e = await spaceEarningsSummary('space-1', 30)
    expect(e.grossCents).toBe(0)
    expect(e.orderCount).toBe(0)
    expect(e.networkGrossCents).toBe(0)
  })
})

// LIVE-766: complete reports reject every unreadable arm rather than disguising a partial sum.
describe('spaceEarningsSummary strict complete report', () => {
  it.each(['commerce_orders', 'events', 'event_tickets', 'space_donations', 'commerce_order_transfers'])('rejects an unreadable %s source', async table => {
    rows = [{ currency: 'usd', amount_cents: 1000, platform_fee_cents: 50, status: 'paid' }]
    failTable = table
    await expect(spaceEarningsSummary('space-1', undefined, true)).rejects.toThrow('offline')
  })
  it('reads every page of commerce, ticket and gift sources', async () => {
    rows = Array.from({ length: 501 }, () => ({ currency: 'usd', amount_cents: 100, platform_fee_cents: 5, status: 'paid' }))
    ticketRows = Array.from({ length: 501 }, () => ({ currency: 'usd', amount_cents: 200, platform_fee_cents: 10, status: 'succeeded' }))
    donationRows = Array.from({ length: 501 }, () => ({ currency: 'usd', amount_cents: 300, platform_fee_cents: 15, status: 'succeeded' }))
    expect(await spaceEarningsSummary('space-1', undefined, true)).toMatchObject({ grossCents: 300600, feeCents: 15030, netCents: 285570, orderCount: 1503 })
  })
  it('rejects mixed currency instead of adding euros as dollars', async () => {
    rows = [{ currency: 'eur', amount_cents: 1000, status: 'paid' }]
    await expect(spaceEarningsSummary('space-1', undefined, true)).rejects.toThrow('currency')
  })
  it('preserves partial refund and network attribution rules in strict mode', async () => {
    rows = [{ currency: 'usd', amount_cents: 1000, platform_fee_cents: 50, status: 'paid', source: 'network', metadata: { refund: { kind: 'partial', refunded_cents: 400 } } }]
    expect(await spaceEarningsSummary('space-1', undefined, true)).toMatchObject({ grossCents: 600, feeCents: 30, netCents: 570, refundedCents: 400, networkGrossCents: 600 })
  })
})


describe('complete consistent earnings windows', () => {
  it('shares one paged source read across fourteen windows and preserves the headline total', async () => {
    const now = Date.parse('2026-10-25T12:00:00.000Z')
    rows = Array.from({ length: 1101 }, () => ({ currency: 'usd', created_at: '2026-10-24T12:00:00.000Z', amount_cents: 100, platform_fee_cents: 5, status: 'paid' }))
    rows.push({ currency: 'usd', created_at: '2026-09-10T12:00:00.000Z', amount_cents: 1000, platform_fee_cents: 50, status: 'paid' })
    rows.push({ currency: 'usd', created_at: '2026-10-26T12:00:00.000Z', amount_cents: 9000, status: 'paid' })
    const windows = [...Array.from({ length: 12 }, (_, i) => (i + 1) * 7), 30, 60]
    const report = await spaceEarningsWindows('space-1', windows, now)
    expect(report[12]).toMatchObject({ netCents: 1101 * 95, orderCount: 1101 })
    expect(report[13].netCents - report[12].netCents).toBe(950)
    expect(readsByTable.commerce_orders).toBe(3)
    expect(readsByTable.events).toBe(1)
    expect(readsByTable.event_tickets).toBe(1)
    expect(readsByTable.space_donations).toBe(1)
    expect(readsByTable.commerce_order_transfers).toBe(1)
  })
  it('preserves refunds and network attribution in the shared windows', async () => {
    const now = Date.parse('2026-10-25T12:00:00.000Z')
    rows = [{ currency: 'usd', created_at: '2026-10-24T12:00:00.000Z', amount_cents: 1000, platform_fee_cents: 50, status: 'paid', source: 'network', metadata: { refund: { kind: 'partial', refunded_cents: 400 } } }]
    ticketRows = [{ currency: 'usd', succeeded_at: '2026-10-24T12:00:00.000Z', amount_cents: 200, platform_fee_cents: 10, status: 'succeeded' }]
    donationRows = [{ currency: 'usd', succeeded_at: '2026-10-24T12:00:00.000Z', amount_cents: 300, platform_fee_cents: 15, status: 'succeeded', source: 'network' }]
    expect((await spaceEarningsWindows('space-1', [7, 30], now))[0]).toMatchObject({ netCents: 1045, refundedCents: 400, networkGrossCents: 900, networkFeeCents: 45 })
  })
  it('returns unknown for an incomplete source and rejects undated window rows', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    failTable = 'commerce_orders'
    expect(await readCompleteSpaceEarnings('space-1', 30)).toBeNull()
    failTable = null
    rows = [{ currency: 'usd', amount_cents: 100, status: 'paid' }]
    await expect(spaceEarningsWindows('space-1', [30])).rejects.toThrow('timestamp')
    errors.mockRestore()
  })
})

// LIVE-2422 (ADR-1978): from the pass-through date a sale also loses the card fee before it reaches the
// seller. The net on screen is gross minus Frequency's fee AND the card fee each sale carried; feeCents
// stays Frequency's fee alone, and a sale made before the date carries no card fee at all.
describe('spaceEarningsSummary — card fee pass-through (LIVE-2422)', () => {
  const FROM = '2027-02-01T08:00:00Z'
  const restore = process.env.CARD_FEE_PASS_THROUGH_FROM
  beforeEach(() => { process.env.CARD_FEE_PASS_THROUGH_FROM = FROM })
  afterAll(() => {
    if (restore === undefined) delete process.env.CARD_FEE_PASS_THROUGH_FROM
    else process.env.CARD_FEE_PASS_THROUGH_FROM = restore
  })

  it('takes the card fee off the net for a sale on or after the date, and none before it', async () => {
    rows = [
      { amount_cents: 2500, platform_fee_cents: 0, status: 'paid', source: 'self', created_at: '2027-02-02T00:00:00Z' },
      { amount_cents: 2500, platform_fee_cents: 0, status: 'paid', source: 'self', created_at: '2027-01-15T00:00:00Z' },
    ]
    const e = await spaceEarningsSummary('space-1')
    expect(e.grossCents).toBe(5000)
    expect(e.feeCents).toBe(0)
    expect(e.cardFeeCents).toBe(103) // 2.9% of $25 + 30c, on the one sale after the date
    expect(e.netCents).toBe(5000 - 103)
  })

  it('counts the card fee a ticket and a gift carried, by when each succeeded', async () => {
    ticketRows = [{ amount_cents: 2500, platform_fee_cents: 250, status: 'succeeded', succeeded_at: '2027-03-01T00:00:00Z' }]
    donationRows = [{ amount_cents: 2500, platform_fee_cents: 0, status: 'succeeded', source: 'self', succeeded_at: '2027-03-01T00:00:00Z' }]
    const e = await spaceEarningsSummary('space-1')
    expect(e.feeCents).toBe(250)
    expect(e.cardFeeCents).toBe(206)
    expect(e.netCents).toBe(5000 - 250 - 206)
  })

  it('reads exactly as before when the pass-through is off', async () => {
    delete process.env.CARD_FEE_PASS_THROUGH_FROM
    rows = [{ amount_cents: 2500, platform_fee_cents: 0, status: 'paid', source: 'self', created_at: '2027-02-02T00:00:00Z' }]
    const e = await spaceEarningsSummary('space-1')
    expect(e.cardFeeCents).toBe(0)
    expect(e.netCents).toBe(2500)
  })
})
