import { expect, it, vi, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { readSpaceOrderPage } from './orders'
import { readMyGifts, readTicketDonationPage } from './space-sales'
import { applyOrdersQuery, ordersCounts } from './orders-view'
import { lowStockWarnings } from './variants'
import { SalesReview } from '@/app/(main)/spaces/[slug]/settings/shop/sales-review'
import { MyGifts } from '@/app/(main)/orders/my-gifts'

const db = vi.hoisted(() => ({
  from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
  in: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
  not: vi.fn().mockReturnThis(), or: vi.fn().mockReturnThis(), range: vi.fn(),
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => db }))
vi.mock('server-only', () => ({}))

const owner = { owner_kind: 'space', owner_space_id: 'ours' }
const order = { id: 'first', status: 'paid', created_at: '2026-12-06', ...owner,
  amount_cents: 5000, metadata: { refund: { kind: 'partial', refunded_cents: 1550 } } }
const gift = { id: 'gift', status: 'succeeded', donor_profile_id: 'alice', amount_cents: 2500, currency: 'usd',
  succeeded_at: '2026-12-06', receipt_state: 'queued', spaces: { name: 'Book club' }, message: 'hidden message' }
const item = { id: 'a', title: 'Print', stock: 1, productKind: 'physical', status: 'active' } as const

beforeEach(() => { vi.clearAllMocks(); db.range.mockReset() })
it('shows only settled gifts for the current account with one sentinel and no private internals', async () => {
  db.range.mockResolvedValueOnce({ data: Array.from({ length: 21 }, (_, i) => ({ ...gift, id: 'donation-' + i })) })
  const html = renderToStaticMarkup(await MyGifts({ profileId: 'alice', page: '2' }))
  expect(db.eq).toHaveBeenCalledWith('donor_profile_id', 'alice')
  expect(db.in).toHaveBeenCalledWith('status', ['succeeded', 'refunded'])
  expect(db.range).toHaveBeenCalledWith(20, 40)
  expect(html).toContain('Older gifts')
  expect(html).toContain('Book club')
  expect(html).toContain('Receipt queued')
  expect(html).not.toMatch(/donation-20|hidden message|alice/)
})
it('tells the donor a disputed gift is on hold, and says nothing about its receipt', async () => {
  db.range.mockResolvedValueOnce({ data: [{ ...gift, disputed_at: '2026-12-20T00:00:00Z' }] })
  const html = renderToStaticMarkup(await MyGifts({ profileId: 'alice' }))
  expect(html).toContain('On hold')
  expect(html).toContain('Your bank is reviewing this payment.')
  expect(html).not.toMatch(/Receipt queued|Refunded/)
})
it('stops on a different profile, a guest, broken source or an invalid amount', async () => {
  expect(await readMyGifts('', 1)).toBeNull()
  expect(db.from).not.toHaveBeenCalled()
  for (const data of [[{ ...gift, donor_profile_id: 'bob' }], [{ ...gift, donor_profile_id: null }],
    [{ ...gift, amount_cents: null }], [{ ...gift, status: 'pending' }], null]) {
    db.range.mockResolvedValueOnce({ data })
    expect(await readMyGifts('alice', 1)).toBeNull()
  }
})
it('keeps refunds and missing receipt guidance distinct', async () => {
  db.range.mockResolvedValueOnce({ data: [{ ...gift, refunded_at: '2026-12-07' }, { ...gift, id: 'two', receipt_state: 'failed' }] })
  const html = renderToStaticMarkup(await MyGifts({ profileId: 'alice' }))
  expect(html).toContain('Refunded')
  expect(html).toContain('receipt is missing')
  expect(html).not.toContain('Receipt queued')
  expect(html).not.toContain('Older gifts')
})
it('alerts on tracked physical inventory and active variants only, and never inherits base stock from a variant', async () => {
  db.range.mockResolvedValueOnce({ data: [
    { id: '1', product_id: 'a', stock: null, name: 'None' },
    { id: '2', product_id: 'a', stock: 0, name: 'Red' },
    { id: '3', product_id: 'a', stock: 10, name: 'Blue' },
  ] })
  const alerts = await lowStockWarnings([item, { ...item, id: 'b', stock: 3 },
    { ...item, id: 'c', status: 'draft' }, { ...item, id: 'd', productKind: 'digital' }])
  expect(db.in).toHaveBeenCalledWith('product_id', ['a','b'])
  expect(db.eq).toHaveBeenCalledWith('active', true)
  expect(alerts).toEqual([{ id: 'a', name: 'Print · Red', left: 0 }, { id: 'b', name: 'Print', left: 3 }])
})
it('withholds all inventory warnings when the last batch fails', async () => {
  db.range.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ error: Error('unavailable') })
  expect(await lowStockWarnings(Array.from({ length: 51 }, (_, i) => ({ ...item, id: String(i) })))).toBeNull()
})
it('includes partial refunds in the refunded filter and review, and keeps other sellers private', async () => {
  const split = { ...order, id: 'split', funds_flow: 'separate', commerce_order_transfers: [
    { ...owner, order_id: 'split', status: 'created', amount_cents: 1000, platform_fee_cents: 10,
      refund_reversal_cents: 310, reversed_cents: 100 },
  ] }
  db.range.mockResolvedValueOnce({ data: [order] }).mockResolvedValueOnce({ data: [split] })
  const page = await readSpaceOrderPage('ours', 5)
  expect(page?.rows.find(o => o.id === 'first')?.partialRefundCents).toBe(1550)
  const narrowed = page?.rows.find(o => o.id === 'split')
  expect(narrowed?.partialRefundCents).toBeUndefined()
  expect(narrowed?.share?.reversalPendingCents).toBe(210)
  const fact = { title: '', buyer: '', partiallyRefunded: true, status: 'paid', needsFulfilment: false, fulfillmentStatus: null }
  expect(ordersCounts([fact]).refunded).toBe(1)
  expect(applyOrdersQuery([fact], row => row, { view: 'refunded', q: '' })).toHaveLength(1)
  const html = renderToStaticMarkup(<SalesReview base="/shop" query={{ history: true, page: 5, view: 'ship', q: '' }} orders={page!.rows} sales={[]} />)
  expect(html).toContain('Payout reversal pending')
  expect(html).toContain('Partial refund')
  expect(html).toContain('page=2')
})
it('distinguishes a pending ledger reversal from a missing receipt', async () => {
  db.range.mockResolvedValueOnce({ data: [
    { ...gift, donor_profile_id: null, receipt_state: 'failed', status: 'refunded', refund_ledger_pending: true },
    { ...gift, donor_profile_id: null, id: 'other', receipt_state: 'pending' },
  ] })
  const page = await readTicketDonationPage('ours', 1, 'donations')
  const html = renderToStaticMarkup(<SalesReview base="/shop" query={{ view: 'all', q: '' }} orders={[]} sales={page!.rows} />)
  expect(html).toContain('Check donation notices')
  expect(html).toContain('Donation ledger pending')
  expect(page?.rows.find(g => g.id === 'gift')?.receiptNeedsAttention).toBeUndefined()
})
