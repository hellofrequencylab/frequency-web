import { createHmac } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The NMI webhook (LIVE-4984) is the backstop for a card sale whose answer was lost: it settles only a
// sale signed with the Space's own signing key, for the order it names, at that order's amount, and
// only when the order is waiting on that sale (bound to it, or held by the pay page's claim).

const ORDER = '11111111-2222-4333-8444-555555555555'
const TXN = '10001234'
const KEY = 'space-nmi-signing-key-0123'

let orderRow: Record<string, unknown> | null
const { settle, updates } = vi.hoisted(() => ({
  settle: vi.fn(async (_input: unknown) => true),
  updates: [] as Record<string, unknown>[],
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => {
      const q: Record<string, unknown> = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({ data: orderRow, error: null }),
        update: (v: Record<string, unknown>) => {
          updates.push(v)
          const u: Record<string, unknown> = { eq: () => u, then: (r: (x: unknown) => void) => r({ error: null }) }
          return u
        },
      }
      return q
    },
  }),
}))
vi.mock('@/lib/commerce/providers/accounts', () => ({ openHealthLineKeys: async () => ({ signingKey: KEY }) }))
vi.mock('@/lib/commerce/health-settle', () => ({ settleHealthLineOrder: (i: unknown) => settle(i) }))

import { POST } from './route'

function event(over: Record<string, unknown> = {}) {
  return JSON.stringify({
    event_id: 'e1',
    event_type: 'transaction.sale.success',
    event_body: { transaction_id: TXN, order_id: ORDER, action: { amount: '42.00' }, ...over },
  })
}
function post(body: string, key = KEY) {
  const nonce = 'abc123'
  const s = createHmac('sha256', key).update(`${nonce}.${body}`).digest('hex')
  return POST(new Request('https://x.test/api/webhooks/nmi', { method: 'POST', body, headers: { 'Webhook-Signature': `t=${nonce},s=${s}` } }))
}

beforeEach(() => {
  orderRow = { id: ORDER, owner_space_id: 'space-1', amount_cents: 4200, status: 'pending', provider_txn_id: TXN }
  settle.mockClear()
  updates.length = 0
})

describe('NMI webhook', () => {
  it('settles a signed sale on the order it is bound to', async () => {
    const res = await post(event())
    expect(res.status).toBe(200)
    expect(settle).toHaveBeenCalledWith({ orderId: ORDER, provider: 'nmi', txnId: TXN, paidCents: 4200 })
  })

  it('binds a sale the pay page lost to its claim, then settles it', async () => {
    orderRow = { ...orderRow, provider_txn_id: 'claim:1700000000000:x' }
    const res = await post(event())
    expect(res.status).toBe(200)
    expect(updates).toEqual([{ provider_txn_id: TXN }])
    expect(settle).toHaveBeenCalled()
  })

  it('refuses a body signed with any other key', async () => {
    const res = await post(event(), 'attacker-key-0123456789')
    expect(res.status).toBe(401)
    expect(settle).not.toHaveBeenCalled()
  })

  it('refuses an order that is not a health-line NMI order', async () => {
    orderRow = null
    expect((await post(event())).status).toBe(401)
    expect(settle).not.toHaveBeenCalled()
  })

  it('never settles a second sale on an order bound to another, or a sale at another amount', async () => {
    orderRow = { ...orderRow, provider_txn_id: '99999999' }
    expect((await post(event())).headers.get('x-frequency-handled')).toBe('txn_mismatch')
    orderRow = { ...orderRow, provider_txn_id: TXN }
    expect((await post(event({ action: { amount: '1.00' } }))).headers.get('x-frequency-handled')).toBe('amount_mismatch')
    expect(settle).not.toHaveBeenCalled()
  })

  it('acknowledges any other event without touching an order', async () => {
    const res = await post(JSON.stringify({ event_type: 'transaction.refund.success', event_body: {} }))
    expect(res.status).toBe(200)
    expect(settle).not.toHaveBeenCalled()
  })
})
