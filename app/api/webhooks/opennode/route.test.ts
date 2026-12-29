import { createHmac } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The OpenNode webhook (LIVE-4985) settles only a charge it can prove: the order must name this charge,
// the signature must be the Space's own key over the charge id, and OpenNode's own re-read must say paid
// at the order's dollar amount.

const ORDER = '11111111-2222-4333-8444-555555555555'
const CHARGE = 'charge-abc-123'
const KEY = 'space-opennode-key'
const sig = (k = KEY, id = CHARGE) => createHmac('sha256', k).update(id).digest('hex')

const order = { id: ORDER, owner_space_id: 'space-1', amount_cents: 4200, currency: 'usd', status: 'pending' }
let orderRow: typeof order | null = order
let charge: Record<string, unknown> | null = null
const { settle, cancel } = vi.hoisted(() => ({
  settle: vi.fn(async (_input: unknown) => true),
  cancel: vi.fn(async (..._args: unknown[]) => undefined),
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => {
      const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: orderRow, error: null }) }
      return q
    },
  }),
}))
vi.mock('@/lib/commerce/providers/accounts', () => ({ openHealthLineKeys: async () => ({ apiKey: KEY }) }))
vi.mock('@/lib/commerce/providers/opennode', async (orig) => {
  const real = await orig<typeof import('@/lib/commerce/providers/opennode')>()
  return { ...real, fetchCharge: async () => charge }
})
vi.mock('@/lib/commerce/health-settle', () => ({ settleHealthLineOrder: (i: unknown) => settle(i), cancelHealthLineOrder: (...a: unknown[]) => cancel(...a) }))

import { POST } from './route'

function post(fields: Record<string, string>) {
  return POST(new Request('https://x.test/api/webhooks/opennode', { method: 'POST', body: new URLSearchParams(fields).toString() }))
}

beforeEach(() => {
  orderRow = order
  charge = { id: CHARGE, status: 'paid', order_id: ORDER, fiatCents: 4200, currency: 'usd', orderId: ORDER }
  settle.mockClear()
  cancel.mockClear()
})

describe('OpenNode webhook', () => {
  it('settles a signed, re-read, matching paid charge', async () => {
    const res = await post({ id: CHARGE, order_id: ORDER, status: 'paid', hashed_order: sig() })
    expect(res.status).toBe(200)
    expect(settle).toHaveBeenCalledWith({ orderId: ORDER, provider: 'opennode', txnId: CHARGE, paidCents: 4200 })
  })

  it('refuses a body signed with any other key', async () => {
    const res = await post({ id: CHARGE, order_id: ORDER, status: 'paid', hashed_order: sig('attacker-key') })
    expect(res.status).toBe(401)
    expect(settle).not.toHaveBeenCalled()
  })

  it('refuses a charge no order names', async () => {
    orderRow = null
    const res = await post({ id: CHARGE, order_id: ORDER, status: 'paid', hashed_order: sig() })
    expect(res.status).toBe(401)
    expect(settle).not.toHaveBeenCalled()
  })

  it('trusts OpenNode, not the body: a body saying paid on an unpaid charge settles nothing', async () => {
    charge = { ...charge, status: 'unpaid' }
    const res = await post({ id: CHARGE, order_id: ORDER, status: 'paid', hashed_order: sig() })
    expect(res.status).toBe(200)
    expect(settle).not.toHaveBeenCalled()
  })

  it('does not settle a paid charge priced differently from its order', async () => {
    charge = { ...charge, fiatCents: 100 }
    await post({ id: CHARGE, order_id: ORDER, status: 'paid', hashed_order: sig() })
    expect(settle).not.toHaveBeenCalled()
  })

  it('cancels the pending order when the invoice expires', async () => {
    charge = { ...charge, status: 'expired' }
    await post({ id: CHARGE, order_id: ORDER, status: 'expired', hashed_order: sig() })
    expect(cancel).toHaveBeenCalledWith(ORDER, 'opennode', CHARGE)
  })
})
