import { describe, expect, it } from 'vitest'
import { marketCard, ticketDate } from './market-card'
import type { MarketItem } from '@/lib/commerce/types'

const item = (o: Partial<MarketItem> = {}): MarketItem => ({
  id: 'p', ownerKind: 'space', ownerProfileId: null, ownerSpaceId: 's', entityId: '', productKind: 'physical', vertical: 'shop',
  title: 'Mug', description: null, images: [], priceCents: 3400, currency: 'usd', stock: null, category: 'Home', status: 'active',
  bookingSpaceId: null, journeyPlanId: null, condition: null, marketPublished: true, tags: [], metadata: {},
  createdAt: '2026-12-12T19:00:00Z', updatedAt: '2026-12-12T19:00:00Z', ...o,
})
const ctx = (checkout: boolean) => ({ ratings: new Map(), verified: new Map(), founding: new Map(), sellers: new Map(), checkout: new Map([['p', checkout]]) })

describe('marketCard (design §3.1)', () => {
  it('a listing that checks out says Buy, and its pill never carries a price', () => {
    const c = marketCard(item(), ctx(true))
    expect([c.cta, c.tone, c.price, c.kicker]).toEqual(['Buy', 'pa', '$34', 'Product · Home'])
  })
  it('an inquiry listing (member, or a Space below Business) is Message to buy, outlined', () => {
    expect(marketCard(item({ ownerKind: 'profile' }), ctx(false))).toMatchObject({ cta: 'Message to buy', tone: 'out' })
  })
  it('contact pricing is On request and never Book', () => {
    const c = marketCard(item({ productKind: 'service', metadata: { service: { priceModel: 'contact' } } }), ctx(true))
    expect([c.price, c.cta]).toEqual(['On request', 'Message to buy'])
  })
  it('sold out wins, and low stock carries a live tag', () => {
    expect(marketCard(item({ stock: 0 }), ctx(true))).toMatchObject({ cta: 'Sold out', tag: 'Sold out' })
    expect(marketCard(item({ stock: 3 }), ctx(true))).toMatchObject({ tag: 'Only 3 left', live: true })
  })
  it('a projected ticket is Get tickets with an all-in note and a date block', () => {
    const c = marketCard({ ...item({ productKind: 'ticket', priceCents: 1800 }), projected: true, href: '/events/x' }, ctx(false))
    expect([c.cta, c.tone, c.priceNote, c.href]).toEqual(['Get tickets', 'pa', 'all in', '/market/events/x'])
    expect(ticketDate('2026-12-12T19:00:00Z')).toEqual({ day: '12', month: 'Dec' })
  })
})
