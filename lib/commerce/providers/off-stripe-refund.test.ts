import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-4986: an order paid on the Space's own gateway is refunded once, from that account, then recorded.
const ORDER = '11111111-2222-4333-8444-555555555555'

let row: Record<string, unknown>
const H = vi.hoisted(() => ({
  updates: [] as Record<string, unknown>[],
  claimOk: true,
  card: vi.fn(async () => ({ kind: 'approved', transactionId: '123456' }) as { kind: string; transactionId?: string; message?: string }),
  paypal: vi.fn(async () => 'refunded' as 'refunded' | 'declined' | 'unknown'),
  record: vi.fn(async () => {}),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => {
      let writing = false
      const q: Record<string, unknown> = {
        select: () => (writing ? { then: (r: (x: unknown) => void) => r({ data: H.claimOk ? [{ id: ORDER }] : [], error: null }) } : q),
        eq: () => q,
        in: () => q,
        is: () => q,
        or: () => q,
        maybeSingle: async () => ({ data: row, error: null }),
        update: (v: Record<string, unknown>) => {
          H.updates.push(v)
          writing = true
          return q
        },
        then: (r: (x: unknown) => void) => r({ error: null }),
      }
      return q
    },
  }),
}))
vi.mock('@/lib/commerce/checkout', () => ({ recordOffStripeRefund: () => H.record() }))
vi.mock('./accounts', () => ({ openHealthLineKeys: async () => ({ securityKey: 'sk' }), paypalMerchantFor: async () => 'MERCHANT123' }))
vi.mock('./nmi', () => ({ refundCardSale: () => H.card() }))
vi.mock('./paypal', () => ({ refundPayPalOrder: () => H.paypal() }))

import { refundOffStripeOrder } from './off-stripe-refund'

beforeEach(() => {
  row = { id: ORDER, owner_space_id: 'space-1', payment_provider: 'nmi', provider_txn_id: '123456', status: 'paid', amount_cents: 4200, metadata: { health_settled: true } }
  H.updates.length = 0
  H.claimOk = true
  H.card.mockClear()
  H.paypal.mockClear()
  H.record.mockClear()
})

describe('refundOffStripeOrder', () => {
  it('refunds a card sale on the Space account, then records the refund', async () => {
    expect(await refundOffStripeOrder(ORDER)).toEqual({ ok: true })
    expect(H.card).toHaveBeenCalledTimes(1)
    expect(H.record).toHaveBeenCalledTimes(1)
  })

  it('refunds a PayPal order the same way', async () => {
    row = { ...row, payment_provider: 'paypal', provider_txn_id: '5O190127TN364715T' }
    expect(await refundOffStripeOrder(ORDER)).toEqual({ ok: true })
    expect(H.paypal).toHaveBeenCalledTimes(1)
  })

  it('waits for settlement before any refund moves money', async () => {
    row = { ...row, metadata: {} }
    expect(await refundOffStripeOrder(ORDER)).toHaveProperty('error')
    expect(H.card).not.toHaveBeenCalled()
  })

  it('refunds an oversold order that settlement stopped on purpose', async () => {
    row = { ...row, metadata: { oversold: true } }
    expect(await refundOffStripeOrder(ORDER)).toEqual({ ok: true })
    expect(H.card).toHaveBeenCalledTimes(1)
  })

  it('does not finish a sent refund before settlement lands', async () => {
    row = { ...row, metadata: { gateway_refund: { state: 'sent' } } }
    expect(await refundOffStripeOrder(ORDER)).toHaveProperty('error')
    expect(H.record).not.toHaveBeenCalled()
  })

  it('sends nothing when another press already holds the order', async () => {
    H.claimOk = false
    expect(await refundOffStripeOrder(ORDER)).toHaveProperty('error')
    expect(H.card).not.toHaveBeenCalled()
  })

  it('refuses while an earlier refund is unconfirmed, and never sends a second one', async () => {
    row = { ...row, metadata: { gateway_refund: { state: 'sending' } } }
    expect(await refundOffStripeOrder(ORDER)).toHaveProperty('error')
    expect(H.card).not.toHaveBeenCalled()
  })

  it('a decline records nothing; an unreadable answer keeps the hold', async () => {
    H.card.mockResolvedValueOnce({ kind: 'declined', message: 'no' })
    expect(await refundOffStripeOrder(ORDER)).toHaveProperty('error')
    expect(H.record).not.toHaveBeenCalled()
    H.card.mockResolvedValueOnce({ kind: 'unknown' })
    expect(await refundOffStripeOrder(ORDER)).toHaveProperty('error')
    expect(H.record).not.toHaveBeenCalled()
  })

  it('refuses Bitcoin with a plain way to do it', async () => {
    row = { ...row, payment_provider: 'opennode' }
    const r = await refundOffStripeOrder(ORDER)
    expect(r).toHaveProperty('error')
    expect(JSON.stringify(r)).toContain('OpenNode')
  })
})
