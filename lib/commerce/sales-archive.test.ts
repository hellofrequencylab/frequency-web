import { describe, expect, it, vi, beforeEach } from 'vitest'
import { readSpaceOrderPage, sellerNames } from './orders'
import { applyOrdersQuery, ordersHref, readOrdersQuery, salesPage, readSalesWindow } from './orders-view'
import { readTicketDonationPage } from './space-sales'

const db = vi.hoisted(() => ({
  from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
  in: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
  not: vi.fn().mockReturnThis(), or: vi.fn().mockReturnThis(), range: vi.fn(),
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => db }))

const owner = { owner_kind: 'space', owner_space_id: 'our-space' }
const order = { id: 'order', status: 'paid', created_at: '2026-11-25T00:00:00Z', ...owner }
const gift = { id: 'gift', status: 'succeeded', succeeded_at: '2026-11-25T00:00:00Z' }

describe('seller archive', () => {
  beforeEach(() => { vi.clearAllMocks() })

  it('only enables archive parameters by request and switches back without stale filters', () => {
    const search = { page: '6', source: 'tickets', view: 'ship' }
    expect(readOrdersQuery(search)).toEqual({ q: '', view: 'ship' })
    const query = readOrdersQuery({ ...search, history: '1' })
    expect(ordersHref('/shop', query)).toBe('/shop?tab=orders&view=ship&history=1&source=tickets&page=6')
    expect(ordersHref('/shop', query, { history: undefined })).toBe('/shop?tab=orders&view=ship')
    for (const invalid of ['0', '-2', '4.3', '2000000', '0x02']) expect(salesPage(invalid)).toBe(1)
  })

  it('reads older orders beyond row 200 with a sentinel and a shorter second stream', async () => {
    db.range.mockResolvedValueOnce({ data: Array.from({ length: 51 }, (_, i) => ({ ...order, id: String(i) })) })
      .mockResolvedValueOnce({ data: null, error: { code: 'PGRST103' } })
    const page = await readSpaceOrderPage('our-space', 5)
    expect(db.eq).toHaveBeenCalledWith('owner_space_id', 'our-space')
    expect(db.range).toHaveBeenCalledWith(200, 250)
    expect(page?.rows).toHaveLength(50)
    expect(page?.more).toBe(true)
    expect(page?.rows.find((row) => row.id === '50')).toBeUndefined()
  })

  it('displays only this seller’s transfer and items on a split order', async () => {
    const share = { ...owner, order_id: 'shared', amount_cents: 850, platform_fee_cents: 100, processing_fee_cents: 50 }
    const shared = {
      ...order, id: 'shared', owner_kind: 'split', owner_space_id: null, funds_flow: 'separate',
      amount_cents: 9000, commerce_order_transfers: [share],
      commerce_order_items: [
        { title: 'Ours', commerce_products: owner },
        { title: 'Private', commerce_products: { ...owner, owner_space_id: 'other' } },
      ],
    }
    db.range.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ data: [shared] })
    const result = await readSpaceOrderPage('our-space', 1)
    expect(db.eq).toHaveBeenCalledWith('commerce_order_transfers.owner_space_id', 'our-space')
    expect(result?.rows).toMatchObject([{ amountCents: 1000, items: [{ title: 'Ours' }] }])
    expect(JSON.stringify(result)).not.toContain('Private')
    db.range.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ data: [{ ...shared, commerce_order_transfers: [] }] })
    expect(await readSpaceOrderPage('our-space', 1)).toBeNull()
  })

  it('scopes donations without invoking ticket or order reads', async () => {
    db.range.mockResolvedValueOnce({ data: [gift] })
    expect(await readTicketDonationPage('our-space', 7, 'donations')).toMatchObject({ more: false, rows: [{ id: 'gift', kind: 'donation' }] })
    expect(db.from.mock.calls).toEqual([['space_donations']])
    expect(db.eq).toHaveBeenCalledWith('space_id', 'our-space')
    expect(db.range).toHaveBeenCalledWith(300, 350)
  })

  it('checks the host and fallback Space before paging tickets and suppresses failed reads', async () => {
    db.range.mockResolvedValueOnce({ data: [{ ...gift, event_id: 'ev', events: { title: 'Yoga' } }] })
    expect(await readTicketDonationPage('s', 1, 'tickets')).toMatchObject({ rows: [{ title: 'Yoga', kind: 'ticket' }] })
    expect(db.or).toHaveBeenCalledWith('host_space_id.eq.s,and(space_id.eq.s,host_space_id.is.null)', { referencedTable: 'events' })
    expect(db.is).toHaveBeenCalledWith('comped_at', null)
    db.range.mockResolvedValueOnce({ data: [], error: { code: 'timeout' } })
    expect(await readTicketDonationPage('s', 3, 'tickets')).toBeNull()
  })
})

describe('searching across sales history',()=>{
  it('continues across pages without repeating the last group or skipping a source',async()=>{
    const page = async(n:number)=>({rows:[n],more:n<5})
    expect(await readSalesWindow(1,true,page)).toEqual({rows:[1,2,3],more:true})
    expect(await readSalesWindow(2,true,page)).toEqual({rows:[4,5],more:false})
    expect(await readSalesWindow(2,false,page)).toEqual({rows:[2],more:true})
  })
  it('fails closed on an incomplete window',async()=>{
    expect(await readSalesWindow(1,true,async n=>n===2 ? null : {rows:[n],more:true})).toBeNull()
    expect(await readSalesWindow(999999,true,async n=>({rows:[n],more:true}))).toBeNull()
  })
})

describe('archive completeness', () => {
  it('finds the oldest sale in more than ten thousand rows without duplication', async () => {
    const sales = Array.from({ length: 10001 }, (_, i) => ({
      title: 'Gift', reference: String(10001 - i), buyer: i === 10000 ? 'José' : 'Someone',
      status: 'paid', needsFulfilment: false, fulfillmentStatus: null,
    }))
    const seen = new Set<string>()
    let n = 0
    const hits: string[] = []
    for (;;) {
      const result = await readSalesWindow(++n, true, async index => ({
        rows: sales.slice((index - 1) * 50, index * 50), more: index * 50 < sales.length,
      }))
      if (!result) throw new Error('Archive failed')
      for (const row of result.rows) seen.add(row.reference)
      hits.push(...applyOrdersQuery(result.rows, row => row, { q: 'jose #1', view: 'all' }).map(row => row.reference))
      if (!result.more) break
    }
    expect(n).toBe(67)
    expect(seen.size).toBe(10001)
    expect(hits).toEqual(['1'])
  })

  it('refuses missing pages, failed buyer names and split data mislabeled as direct', async () => {
    expect(await readSalesWindow(1, true, async () => { throw new Error('offline') })).toBeNull()
    db.range.mockResolvedValueOnce({ data: null }).mockResolvedValueOnce({ data: [] })
    expect(await readSpaceOrderPage('our-space', 1)).toBeNull()
    db.range.mockResolvedValueOnce({ data: [{ ...order, funds_flow: 'separate' }] }).mockResolvedValueOnce({ data: [] })
    expect(await readSpaceOrderPage('our-space', 1)).toBeNull()
    db.in.mockResolvedValueOnce({ data: null, error: { code: 'timeout' } })
    await expect(sellerNames([{ kind: 'profile', profileId: 'buyer', spaceId: null }], true)).rejects.toThrow()
    db.range.mockResolvedValueOnce({ data: [{ ...gift, donor_profile_id: 'profile' }] })
    db.in.mockResolvedValueOnce({ data: null, error: { code: 'timeout' } })
    expect(await readTicketDonationPage('our-space', 1, 'donations')).toBeNull()
  })
})
