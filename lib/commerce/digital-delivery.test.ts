import { describe, expect, it } from 'vitest'
import { deliverDigitalOrder, deliveriesFor, lookupSpaceGiftCard, orderIsAllDigital, redeemSpaceGiftCard } from './digital-delivery'
import type { GiftCardRecord } from './gift-cards'

const NOW = '2026-12-02T00:00:00.000Z'
const item = (id: string, kind: 'physical' | 'digital' | 'service', delivery?: Record<string, unknown>) => ({
  id,
  title: `Item ${id}`,
  qty: 1,
  unit_cents: 2000,
  commerce_products: { product_kind: kind, metadata: delivery ? { delivery } : {} },
})
const card = (itemId: string, unit: number, code: string): GiftCardRecord => ({
  code, itemId, unit, initialCents: 2000, balanceCents: 2000, currency: 'usd', issuedAt: NOW, redemptions: [],
})

describe('digital hand-over (SCAN-1463)', () => {
  it('hands over codes, downloads and links, and nothing for shipped or booked items', () => {
    const items = [
      item('g', 'digital', { mode: 'gift_card', note: 'Use at any session.' }),
      item('d', 'digital', { mode: 'download', url: 'https://x.com/f.pdf' }),
      item('l', 'digital', { mode: 'link', url: 'https://x.com/course', label: 'Open the course' }),
      item('p', 'physical'),
      item('s', 'service'),
    ]
    expect(deliveriesFor(items, [card('g', 1, 'GIFT-B'), card('g', 0, 'GIFT-A'), card('other', 0, 'GIFT-X')])).toEqual([
      {
        title: 'Item g',
        note: 'Use at any session.',
        mode: 'gift_card',
        codes: [
          { code: 'GIFT-A', cents: 2000, currency: 'usd' },
          { code: 'GIFT-B', cents: 2000, currency: 'usd' },
        ],
      },
      { title: 'Item d', mode: 'download', url: 'https://x.com/f.pdf' },
      { title: 'Item l', mode: 'link', url: 'https://x.com/course', label: 'Open the course' },
    ])
  })

  it('reads an old digital row with no stored delivery as a download with no link yet', () => {
    expect(deliveriesFor([item('d', 'digital')], [])).toEqual([{ title: 'Item d', mode: 'download' }])
  })

  it('marks delivered only when nothing on the order ships', () => {
    expect(orderIsAllDigital([item('g', 'digital', { mode: 'gift_card' })])).toBe(true)
    expect(orderIsAllDigital([item('g', 'digital', { mode: 'gift_card' }), item('p', 'physical')])).toBe(false)
    expect(orderIsAllDigital([item('s', 'service')])).toBe(false)
    expect(orderIsAllDigital([])).toBe(false)
  })
})

// A tiny stand-in for the Supabase query builder: records each chain and answers from `reply`.
function fakeClient(reply: (call: { table: string; op: string; filters: unknown[][]; payload?: unknown }) => unknown) {
  const calls: { table: string; op: string; filters: unknown[][]; payload?: unknown }[] = []
  const client = {
    from(table: string) {
      const call = { table, op: 'select', filters: [] as unknown[][], payload: undefined as unknown }
      calls.push(call)
      const q: Record<string, unknown> = {}
      const chain = (name: string) => (...args: unknown[]) => {
        call.filters.push([name, ...args])
        return q
      }
      for (const n of ['select', 'eq', 'in', 'contains', 'limit']) q[n] = chain(n)
      q.update = (payload: unknown) => {
        call.op = 'update'
        call.payload = payload
        return q
      }
      q.maybeSingle = () => Promise.resolve(reply(call))
      q.then = (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(reply(call)).then(ok, bad)
      return q
    },
  }
  return { client: client as never, calls }
}

describe('gift card desk (SCAN-1464)', () => {
  const stored = { code: 'GIFT-AAAA-BBBB-CCCC', itemId: 'i1', unit: 0, initialCents: 2000, balanceCents: 2000, currency: 'usd', issuedAt: NOW, redemptions: [] }
  const order = { id: 'o1', status: 'paid', metadata: { refunds: [], giftCards: [stored] }, guest_email: 'b@x.com', buyer_profile_id: null }

  it('keeps a failed item read distinct from an order with no downloads', async () => {
    const { client, calls } = fakeClient(c => c.table === 'commerce_order_items'
      ? { error: { message: 'items offline' } }
      : { data: order })
    await expect(deliverDigitalOrder(client, order.id)).rejects.toThrow('items offline')
    expect(calls.filter(c => c.op === 'update')).toHaveLength(0)
  })

  it('does not issue codes over a newer refund or overwrite a concurrent metadata change', async () => {
    const before = { refunds: [], settlement: 'first' }
    const { client, calls } = fakeClient(c => {
      if (c.table === 'commerce_order_items') return { data: [item('i1', 'digital', { mode: 'gift_card' })] }
      if (c.op !== 'update') return { data: { ...order, metadata: before, fulfillment_status: 'pending' } }
      return { data: [] }
    })
    await expect(deliverDigitalOrder(client, order.id)).rejects.toThrow('gift card issue wrote nothing')
    const writes = calls.filter(c => c.op === 'update')
    expect(writes).toHaveLength(1)
    expect(writes[0].filters).toContainEqual(['in', 'status', ['paid', 'fulfilled']])
    expect(writes[0].filters).toContainEqual(['eq', 'metadata', JSON.stringify(before)])
  })

  it('refuses redemption when a refund lands after the initial balance read', async () => {
    const { client } = fakeClient(c => {
      if (c.op !== 'update') return { data: [order] }
      const guarded = c.filters.some(([op, key, statuses]) =>
        op === 'in' && key === 'status' && Array.isArray(statuses) && !statuses.includes('refunded'))
      return { data: guarded ? [] : [{ id: order.id }] }
    })
    expect(await redeemSpaceGiftCard(client, { spaceId: 's1', code: stored.code, cents: 500, by: 'p1' })).toMatchObject({ ok: false })
  })

  it('keeps a fulfillment failure retryable and reuses the gift code issued before the failure', async () => {
    let attempts = 0
    const { client, calls } = fakeClient(c => {
      if (c.table === 'commerce_order_items') return { data: [item('i1', 'digital', { mode: 'gift_card' })] }
      if (c.op !== 'update') return { data: { ...order, fulfillment_status: 'pending' } }
      return ++attempts === 1 ? { error: { message: 'fulfillment offline' } } : { data: [{ id: 'o1' }] }
    })
    await expect(deliverDigitalOrder(client, order.id)).rejects.toThrow('fulfillment offline')
    expect(await deliverDigitalOrder(client, order.id)).toMatchObject([{ codes: [{ code: stored.code }] }])
    const writes = calls.filter(c => c.op === 'update')
    expect(writes).toHaveLength(2)
    for (const write of writes) {
      expect(write.payload).toEqual({ fulfillment_status: 'delivered' })
      expect(write.filters).toContainEqual(['in', 'status', ['paid', 'fulfilled']])
    }
  })

  it('takes value off a code, keeps the rest of the metadata, and guards on the balance it read', async () => {
    const { client, calls } = fakeClient((c) => (c.op === 'update' ? { data: [{ id: 'o1' }], error: null } : { data: [order], error: null }))
    const res = await redeemSpaceGiftCard(client, { spaceId: 's1', code: stored.code, cents: 500, by: 'p1', now: new Date(NOW) })
    expect(res).toEqual({ ok: true, balanceCents: 1500 })
    const write = calls.find((c) => c.op === 'update')!
    const meta = (write.payload as { metadata: { refunds: unknown; giftCards: GiftCardRecord[] } }).metadata
    expect(meta.refunds).toEqual([])
    expect(meta.giftCards[0].balanceCents).toBe(1500)
    expect(write.filters).toContainEqual(['contains', 'metadata', { giftCards: [{ code: stored.code, balanceCents: 2000 }] }])
    expect(calls[0].filters).toContainEqual(['eq', 'owner_space_id', 's1'])
  })

  it('tells the second person at the desk to look again when the balance moved', async () => {
    const { client } = fakeClient((c) => (c.op === 'update' ? { data: [], error: null } : { data: [order], error: null }))
    expect(await redeemSpaceGiftCard(client, { spaceId: 's1', code: stored.code, cents: 500, by: null })).toEqual({
      ok: false,
      error: 'This gift card just changed. Look it up again.',
    })
  })

  it('refuses a refunded order and a code from another Space', async () => {
    const refunded = fakeClient(() => ({ data: [{ ...order, status: 'refunded' }], error: null }))
    expect((await redeemSpaceGiftCard(refunded.client, { spaceId: 's1', code: stored.code, cents: 1, by: null })).ok).toBe(false)
    const none = fakeClient(() => ({ data: [], error: null }))
    expect(await lookupSpaceGiftCard(none.client, 's2', stored.code)).toBeNull()
  })

  it('looks a code up with its balance, buyer and validity', async () => {
    const { client } = fakeClient((c) => (c.table === 'commerce_order_items' ? { data: { title: 'Gift Card' }, error: null } : { data: [order], error: null }))
    expect(await lookupSpaceGiftCard(client, 's1', stored.code)).toMatchObject({
      orderId: 'o1', title: 'Gift Card', balanceCents: 2000, buyer: 'b@x.com', valid: true,
    })
  })
})
