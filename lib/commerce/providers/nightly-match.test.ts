import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-4994: the match settles, binds, releases, records and refunds only on what the gateway says.
const ORDER = '11111111-2222-4333-8444-555555555555'
const OLD = new Date(Date.now() - 2 * 60 * 60_000).toISOString()

const H = vi.hoisted(() => ({
  reads: [] as unknown[][],
  updates: [] as Record<string, unknown>[],
  settle: vi.fn(async () => true),
  record: vi.fn(async () => {}),
  refund: vi.fn(async () => ({ ok: true }) as { ok: true } | { error: string }),
  query: vi.fn(async () => [] as unknown[] | null),
  paypal: vi.fn(async () => 'unknown' as 'refunded' | 'not_refunded' | 'unknown'),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => {
      let writing = false
      const q: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'in', 'is', 'lt', 'like', 'order', 'limit']) q[m] = () => q
      q.update = (v: Record<string, unknown>) => {
        H.updates.push(v)
        writing = true
        return q
      }
      q.maybeSingle = async () => ({ data: { metadata: { gateway_refund: { state: 'sending' } } }, error: null })
      q.then = (r: (x: unknown) => void) => r(writing ? { data: [{ id: ORDER }], error: null } : { data: H.reads.shift() ?? [], error: null })
      return q
    },
  }),
}))
vi.mock('@/lib/commerce/checkout', () => ({ recordOffStripeRefund: () => H.record() }))
vi.mock('@/lib/commerce/health-settle', () => ({ settleHealthLineOrder: () => H.settle() }))
vi.mock('./accounts', () => ({ openHealthLineKeys: async () => ({ securityKey: 'sk' }), paypalMerchantFor: async () => 'MERCHANT123' }))
vi.mock('./nmi', () => ({ queryNmi: () => H.query() }))
vi.mock('./paypal', () => ({ paypalRefundState: () => H.paypal() }))
vi.mock('./off-stripe-refund', () => ({ refundOffStripeOrder: () => H.refund() }))

import { reconcileOffStripeOrders } from './nightly-match'

const run = () => reconcileOffStripeOrders({ limit: 10, exhausted: () => false })
const row = (over: Record<string, unknown>) => ({ id: ORDER, owner_space_id: 'space-1', payment_provider: 'nmi', provider_txn_id: '123456', status: 'paid', amount_cents: 4200, metadata: {}, ...over })
const sale = (amount: string, condition = 'pendingsettlement', extra: unknown[] = []) => ({
  transactionId: '987654', orderId: ORDER, condition,
  actions: [{ type: 'sale', success: true, amountCents: Math.round(Number(amount) * 100) }, ...extra],
})

beforeEach(() => {
  H.reads = []
  H.updates.length = 0
  for (const f of [H.settle, H.record, H.refund, H.query, H.paypal]) f.mockClear()
  H.query.mockResolvedValue([])
  H.paypal.mockResolvedValue('unknown')
})

describe('reconcileOffStripeOrders', () => {
  it('settles a paid order whose settlement never finished', async () => {
    H.reads = [[row({})], [], [], [], []]
    expect((await run()).settled).toBe(1)
  })

  it('binds and settles a card claim NMI approved for the right amount', async () => {
    H.reads = [[], [row({ status: 'pending', provider_txn_id: `claim:${Date.now() - 20 * 60_000}:x` })], [], [], []]
    H.query.mockResolvedValue([sale('42.00')])
    const out = await run()
    expect(out.claimsBound).toBe(1)
    expect(H.updates[0]).toEqual({ provider_txn_id: '987654' })
    expect(H.settle).toHaveBeenCalledTimes(1)
  })

  it('releases a claim NMI has no sale for, and leaves one it cannot answer', async () => {
    H.reads = [[], [row({ status: 'pending', provider_txn_id: `claim:${Date.now() - 20 * 60_000}:x` })], [], [], []]
    expect((await run()).claimsReleased).toBe(1)
    H.reads = [[], [row({ status: 'pending', provider_txn_id: `claim:${Date.now() - 20 * 60_000}:x` })], [], [], []]
    H.query.mockResolvedValue(null)
    H.updates.length = 0
    expect((await run()).claimsReleased).toBe(0)
    expect(H.updates).toHaveLength(0)
  })

  it('never binds a sale for another amount', async () => {
    H.reads = [[], [row({ status: 'pending', provider_txn_id: `claim:${Date.now() - 20 * 60_000}:x` })], [], [], []]
    H.query.mockResolvedValue([sale('10.00')])
    const out = await run()
    expect(out.claimsBound + out.claimsReleased).toBe(0)
    expect(H.updates).toHaveLength(0)
  })

  it('records a stuck refund the gateway shows, and clears one it does not', async () => {
    const stuck = () => row({ metadata: { gateway_refund: { state: 'sending', at: OLD } } })
    H.reads = [[], [], [stuck()], [], []]
    H.query.mockResolvedValue([{ ...sale('42.00', 'complete', [{ type: 'refund', success: true, amountCents: 4200 }]), transactionId: '123456' }])
    expect((await run()).refundsRecorded).toBe(1)
    H.reads = [[], [], [stuck()], [], []]
    H.query.mockResolvedValue([{ ...sale('42.00', 'complete'), transactionId: '123456' }])
    H.record.mockClear()
    expect((await run()).markersCleared).toBe(1)
    expect(H.record).not.toHaveBeenCalled()
  })

  it('never binds a sale NMI has since refunded', async () => {
    H.reads = [[], [row({ status: 'pending', provider_txn_id: `claim:${Date.now() - 20 * 60_000}:x` })], [], [], []]
    H.query.mockResolvedValue([sale('42.00', 'complete', [{ type: 'refund', success: true, amountCents: 4200 }])])
    const out = await run()
    expect(out.claimsBound).toBe(0)
    expect(out.claimsReleased).toBe(1)
    expect(H.settle).not.toHaveBeenCalled()
  })

  it('keeps the claim when another sale for the order still stands', async () => {
    H.reads = [[], [row({ status: 'pending', provider_txn_id: `claim:${Date.now() - 20 * 60_000}:x` })], [], [], []]
    H.query.mockResolvedValue([
      sale('42.00', 'complete', [{ type: 'refund', success: true, amountCents: 4200 }]),
      { ...sale('10.00'), transactionId: '555555' },
    ])
    const out = await run()
    expect(out.claimsReleased + out.claimsBound).toBe(0)
    expect(H.updates).toHaveLength(0)
  })

  it('leaves a partial gateway refund for a person', async () => {
    H.reads = [[], [], [row({ metadata: { gateway_refund: { state: 'sending', at: OLD } } })], [], []]
    H.query.mockResolvedValue([{ ...sale('42.00', 'complete', [{ type: 'refund', success: true, amountCents: 1000 }]), transactionId: '123456' }])
    const out = await run()
    expect(out.refundsRecorded + out.markersCleared).toBe(0)
    expect(H.record).not.toHaveBeenCalled()
  })

  it('finishes a cut-short unwind and refunds an oversold order', async () => {
    H.reads = [[], [], [], [row({ status: 'refunded', metadata: { gateway_refund: { state: 'sent' } } })], [row({ payment_provider: 'paypal', metadata: { oversold: true } })]]
    const out = await run()
    expect(out.unwound).toBe(1)
    expect(out.oversoldRefunded).toBe(1)
  })
})
