import { describe, expect, it, vi, beforeEach } from 'vitest'

const db = vi.hoisted(() => ({
  from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
  in: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
  range: vi.fn(), maybeSingle: vi.fn(),
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => db }))
import { buyerDownloadUrl, listBuyerDownloads } from './purchase-library'

const itemId = '10000000-1111-1111-1111-111111111111'
const url = 'https://seller.example/download?signature=private'
const order = { status: 'paid', buyer_profile_id: 'buyer', refunded_at: null }
const delivery = { mode: 'download', url }
const product = { product_kind: 'digital', metadata: { delivery }, status: 'active' }
const line = { id: itemId, title: 'Stillness', order_id: 'order-123', commerce_orders: order, commerce_products: product }

describe('buyer download recovery', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    db.range.mockResolvedValue({ data: [line] })
    db.maybeSingle.mockResolvedValue({ data: line })
  })

  it('scopes both reads to the buyer and settled order, and never serializes the seller link', async () => {
    const page = await listBuyerDownloads('buyer', 5)
    expect(db.range).toHaveBeenCalledWith(200, 250)
    expect(page?.cards[0]).toMatchObject({ id: itemId, host: 'seller.example' })
    expect(JSON.stringify(page)).not.toContain('signature')
    expect(await buyerDownloadUrl('buyer', itemId, 'seller.example')).toBe(url)
    expect(db.eq.mock.calls.filter(([key]) => key === 'commerce_orders.buyer_profile_id')).toEqual([
      ['commerce_orders.buyer_profile_id', 'buyer'], ['commerce_orders.buyer_profile_id', 'buyer'],
    ])
    expect(db.is).toHaveBeenCalledWith('commerce_orders.refunded_at', null)
    expect(db.in).toHaveBeenCalledWith('commerce_orders.status', ['paid', 'fulfilled'])
    expect(db.eq).toHaveBeenCalledWith('id', itemId)
  })

  it('rechecks each opening after a refund or account change', async () => {
    expect(await buyerDownloadUrl('other', itemId, 'seller.example')).toBeNull()
    expect(await buyerDownloadUrl('buyer', itemId, 'old.example')).toBeNull()
    for (const changed of [{ status: 'cancelled' }, { status: 'failed' }, { refunded_at: '2026-01-02' }]) {
      db.maybeSingle.mockResolvedValue({ data: { ...line, commerce_orders: { ...order, ...changed } } })
      expect(await buyerDownloadUrl('buyer', itemId, 'seller.example')).toBeNull()
    }
  })

  it('never resolves a gift code, unsafe link, or removed product', async () => {
    for (const changed of [
      { status: 'archived' }, { product_kind: 'physical' },
      ...[{ mode: 'gift_card' }, { url: 'http://seller.example' }, { url: 'https://login@seller.example' }, { url: 'data:,no' }]
        .map((patch) => ({ metadata: { delivery: { ...delivery, ...patch } } })),
    ]) {
      db.maybeSingle.mockResolvedValue({ data: { ...line, commerce_products: { ...product, ...changed } } })
      expect(await buyerDownloadUrl('buyer', itemId, 'seller.example')).toBeNull()
    }
  })

  it('respects a hidden product or order when the session loses visibility', async () => {
    db.range.mockResolvedValue({ data: [] })
    db.maybeSingle.mockResolvedValue({ data: null })
    expect(await listBuyerDownloads('buyer', 1)).toEqual({ cards: [], more: false })
    expect(await buyerDownloadUrl('buyer', itemId, 'seller.example')).toBeNull()
  })

  it('keeps a visible sold out purchase available and handles failed reads honestly', async () => {
    db.maybeSingle.mockResolvedValue({ data: { ...line, commerce_products: { ...product, status: 'sold_out' } } })
    expect(await buyerDownloadUrl('buyer', itemId, 'seller.example')).toBe(url)
    db.range.mockResolvedValue({ data: [], error: new Error() })
    expect(await listBuyerDownloads('buyer', 1)).toBeNull()
    expect(await buyerDownloadUrl('buyer', 'bad', 'seller.example')).toBeNull()
    expect(db.maybeSingle).toHaveBeenCalledTimes(1)
  })
})
