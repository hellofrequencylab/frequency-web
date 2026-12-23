import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const orderRows = vi.hoisted(() => [] as Record<string, unknown>[])
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const q: Record<string, unknown> = {}
      for (const op of ['select', 'eq', 'in', 'or', 'is', 'not', 'order', 'limit']) q[op] = () => q
      q.then = (f: (v: unknown) => unknown) => Promise.resolve(f({ data: table === 'commerce_orders' ? orderRows : [], error: null }))
      return q
    },
  }),
}))

import { saleStatus } from './space-sales'

describe('saleStatus (LIVE-2545)', () => {
  it('reads a settled sale as paid', () => {
    expect(saleStatus('succeeded', null)).toBe('paid')
  })
  it('reads either the status or the stamp as refunded', () => {
    expect(saleStatus('refunded', null)).toBe('refunded')
    expect(saleStatus('succeeded', '2026-11-27T00:00:00Z')).toBe('refunded')
  })
  it('reads a payment the bank holds as disputed, until it is refunded', () => {
    expect(saleStatus('succeeded', null, '2026-12-20T00:00:00Z')).toBe('disputed')
    expect(saleStatus('refunded', '2026-12-21T00:00:00Z', '2026-12-20T00:00:00Z')).toBe('refunded')
    expect(saleStatus('pending', null, '2026-12-20T00:00:00Z')).toBeNull()
  })
  it('lists nothing that is not a sale', () => {
    expect(saleStatus('pending', null)).toBeNull()
    expect(saleStatus('failed', null)).toBeNull()
  })
})

import { lifetimeSpendCents, listSpacePurchasesForPerson } from './space-sales'

describe('lifetimeSpendCents (LIVE-2549)', () => {
  it('adds what stands and leaves refunds out', () => {
    expect(
      lifetimeSpendCents([
        { amountCents: 4400, status: 'paid' },
        { amountCents: 4400, status: 'refunded' },
        { amountCents: 1000, status: 'paid' },
      ]),
    ).toBe(5400)
  })

  it('takes a partial order refund off, once, and never more than was paid', async () => {
    const order = (id: string, status: string, refund?: Record<string, unknown>) => ({
      id, status, amount_cents: 5000, platform_fee_cents: 0, currency: 'usd', created_at: '2026-12-01T00:00:00Z',
      stripe_payment_intent_id: null, commerce_order_items: [{ title: 'Print', qty: 1 }], metadata: refund ? { refund } : {},
    })
    orderRows.push(
      order('whole', 'paid'),
      order('part', 'fulfilled', { kind: 'partial', refunded_cents: 1550 }),
      order('over', 'paid', { kind: 'partial', refunded_cents: 9900 }),
      order('back', 'refunded', { kind: 'partial', refunded_cents: 1000 }),
    )
    const sales = await listSpacePurchasesForPerson('s1', { profileId: 'p1', email: null })
    expect(Object.fromEntries(sales.map((s) => [s.id, s.partialRefundCents]))).toEqual({ whole: undefined, part: 1550, over: 5000, back: undefined })
    expect(lifetimeSpendCents(sales)).toBe(5000 + 3450)
  })
})
