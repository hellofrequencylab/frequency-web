import { beforeEach, describe, expect, it, vi } from 'vitest'

// The PayPal webhook (LIVE-4992) is the backstop for a capture whose answer was lost: it settles only an
// event PayPal itself verified, for the order and PayPal order it names, at that order's amount.

const ORDER = '11111111-2222-4333-8444-555555555555'
const PP = '5O190127TN364715T'

let orderRow: Record<string, unknown> | null
let verified = true
const { settle } = vi.hoisted(() => ({ settle: vi.fn(async (_input: unknown) => true) }))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => {
      const q: Record<string, unknown> = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: orderRow, error: null }) }
      return q
    },
  }),
}))
vi.mock('@/lib/commerce/health-settle', () => ({ settleHealthLineOrder: (i: unknown) => settle(i) }))
vi.mock('@/lib/commerce/providers/paypal', async () => {
  const real = await vi.importActual<typeof import('@/lib/commerce/providers/paypal')>('@/lib/commerce/providers/paypal')
  return { readCaptureEvent: real.readCaptureEvent, verifyPayPalSignature: async () => verified }
})
vi.mock('server-only', () => ({}))

import { POST } from './route'

function event(over: Record<string, unknown> = {}) {
  return JSON.stringify({
    event_type: 'PAYMENT.CAPTURE.COMPLETED',
    resource: {
      id: 'CAP1',
      status: 'COMPLETED',
      custom_id: ORDER,
      amount: { value: '42.00', currency_code: 'USD' },
      supplementary_data: { related_ids: { order_id: PP } },
      ...over,
    },
  })
}
const post = (body: string) => POST(new Request('https://x.test/api/webhooks/paypal', { method: 'POST', body }))

beforeEach(() => {
  orderRow = { id: ORDER, amount_cents: 4200, currency: 'usd', status: 'pending', provider_txn_id: PP }
  verified = true
  settle.mockClear()
})

describe('PayPal webhook', () => {
  it('settles a verified capture on the order and PayPal order it names', async () => {
    const res = await post(event())
    expect(res.headers.get('x-frequency-handled')).toBe('settled')
    expect(settle).toHaveBeenCalledWith({ orderId: ORDER, provider: 'paypal', txnId: PP, paidCents: 4200 })
  })

  it('refuses an event PayPal did not verify, before reading anything', async () => {
    verified = false
    const res = await post(event())
    expect(res.status).toBe(401)
    expect(settle).not.toHaveBeenCalled()
  })

  it('never settles a capture for another PayPal order or a different amount', async () => {
    orderRow = { ...orderRow, provider_txn_id: 'OTHERORDER123' }
    expect((await post(event())).headers.get('x-frequency-handled')).toBe('txn_mismatch')
    orderRow = { ...orderRow, provider_txn_id: PP }
    expect((await post(event({ amount: { value: '1.00', currency_code: 'USD' } }))).headers.get('x-frequency-handled')).toBe('amount_mismatch')
    expect(settle).not.toHaveBeenCalled()
  })

  it('ignores other event types', async () => {
    const res = await post(JSON.stringify({ event_type: 'CHECKOUT.ORDER.APPROVED', resource: {} }))
    expect(res.headers.get('x-frequency-handled')).toBe('ignored_CHECKOUT.ORDER.APPROVED')
    expect(settle).not.toHaveBeenCalled()
  })
})
