import { describe, expect, it } from 'vitest'
import type { CommerceProduct } from '@/lib/commerce/types'
import type { MembershipTier } from '@/lib/spaces/memberships'
import type { SpaceEventItem } from '@/lib/spaces/content-data'
import { readTravelLive, travelRows } from './travel-live'
import { docHasTravelBlocks, travelLiveFrom, type TravelLiveInput, type TravelTierSource } from './travel-live-from'

const NOW = new Date('2027-01-10T12:00:00Z')
const trip = (over: Partial<SpaceEventItem> = {}): SpaceEventItem =>
  ({ id: 'e1', slug: 'coast-week', title: 'Coast week', startsAt: '2027-04-12T15:00:00Z', endsAt: '2027-04-18T14:00:00Z', timeZone: 'UTC', description: 'Seven slow days.', location: 'Pacific coast', capacity: 12, going: 4, coverUrl: null, coverFocus: null, priceLabel: 'From $1450', ticketsMode: true, ticketsOnSale: true, isCancelled: false, ...over }) as SpaceEventItem
const tier = (over: Partial<TravelTierSource>): TravelTierSource => ({ id: 't', name: 'Shared room', description: 'Two beds, sea side', pricing_mode: 'fixed', price_cents: 145000, min_cents: null, suggested_cents: null, quantity: 6, sold: 2, sales_start_at: null, sales_starts_days_before: null, sales_end_at: null, active: true, ...over })
const product = (over: Partial<CommerceProduct>): CommerceProduct =>
  ({ id: 'p1', productKind: 'physical', title: 'Trip print', description: 'A print', images: [], priceCents: 4000, currency: 'usd', category: null, status: 'active', metadata: {}, ...over }) as CommerceProduct
const plan = (over: Partial<MembershipTier>): MembershipTier => ({ id: 'm1', name: 'Alumni', description: 'Early dates', priceCents: 900, interval: 'month', benefits: [], capacity: null, isActive: true, ...over }) as MembershipTier
const input = (over: Partial<TravelLiveInput> = {}): TravelLiveInput => ({ slug: 'longtable', now: NOW, switches: { memberships: true, shop: true, qr: true }, events: [], past: [], tiers: [], questions: 0, membershipTiers: [], products: [], posts: null, ...over })

describe('the Travel bag', () => {
  it('is empty when the Space has no rows: nothing on, no price anywhere', () => {
    const bag = travelLiveFrom(input())
    expect(bag).toEqual({
      trips: [], past: [], rooms: { on: false, rows: [] }, deposit: { on: false, amount: '', due: '' }, travelerForm: { on: false }, checkin: { on: false },
      gift: { on: false, amounts: [], href: null }, plans: { on: false, rows: [] }, shop: { on: false, rows: [] }, posts: { on: false, rows: [] },
    })
    expect(JSON.stringify(bag)).not.toMatch(/\$|\d/)
  })
  it('is the shape the blocks read', () => {
    const bag = readTravelLive({ travel: travelLiveFrom(input({ events: [trip()], tiers: [tier({})] })) })
    expect(travelRows(bag?.rooms)).toHaveLength(1)
    expect(bag?.trips?.[0]?.title).toBe('Coast week')
  })
  it('prints a room price only from its ticket tier', () => {
    const tiers = [tier({ id: 'a' }), tier({ id: 'b', name: 'Own room', price_cents: 189000, quantity: 4, sold: 3 }), tier({ id: 'c', name: 'Pay what you can', pricing_mode: 'sliding', price_cents: null, min_cents: 90000, quantity: null }), tier({ id: 'd', name: 'Scholarship', pricing_mode: 'free', price_cents: null })]
    const { rooms, trips } = travelLiveFrom(input({ events: [trip()], tiers }))
    expect(rooms?.rows.map((r) => [r.name, r.price, r.left, r.of, r.status])).toEqual([
      ['Shared room', '$1,450', 4, 6, 'open'],
      ['Own room', '$1,890', 1, 4, 'few'],
      ['Pay what you can', 'From $900', null, null, 'open'],
      ['Scholarship', 'Free', 4, 6, 'open'],
    ])
    expect(rooms?.rows.every((r) => r.href === '/events/coast-week' && r.image === null)).toBe(true)
    // One room is uncounted, so the trip keeps its own capacity and going, and the event's own price label.
    expect(trips?.[0]).toMatchObject({ capacity: 12, going: 4, priceLabel: 'From $1,450' })
    expect(trips?.[0]?.left).toBeUndefined()
  })
  it('never prints a price the tiers do not hold', () => {
    const none = travelLiveFrom(input({ events: [trip({ priceLabel: null })] }))
    expect(none.rooms).toEqual({ on: false, rows: [] })
    expect(JSON.stringify(none)).not.toContain('$')
    // Tickets that nobody can be paid for yet: the reader withholds the event price, so the rooms and the deposit wait too.
    const held = travelLiveFrom(input({ events: [trip({ priceLabel: null, ticketsOnSale: false })], tiers: [tier({}), tier({ id: 'dep', name: 'Deposit', price_cents: 30000 }), tier({ id: 'bal', name: 'Balance', sales_end_at: '2027-03-01T00:00:00Z' })] }))
    expect(held.rooms).toEqual({ on: false, rows: [] })
    expect(held.deposit?.on).toBe(false)
    expect(JSON.stringify(held)).not.toContain('$')
  })
  it('counts the next trip from its rooms, and marks it sold out or closed from them', () => {
    const full = travelLiveFrom(input({ events: [trip(), trip({ id: 'e2', slug: 'desert', title: 'Desert week', startsAt: '2027-06-01T15:00:00Z' })], tiers: [tier({ sold: 6 }), tier({ id: 'b', quantity: 4, sold: 4 })] }))
    expect(full.trips?.[0]).toMatchObject({ left: 0, status: 'soldout' })
    expect(full.rooms?.rows.map((r) => r.status)).toEqual(['soldout', 'soldout'])
    expect(full.trips?.[1]?.status).toBeUndefined()
    const closed = travelLiveFrom(input({ events: [trip()], tiers: [tier({ sales_end_at: '2027-01-01T00:00:00Z' })] }))
    expect(closed.rooms?.rows[0]?.status).toBe('closed')
    expect(closed.trips?.[0]).toMatchObject({ left: 4, status: 'closed' })
    // A room whose sales have not opened is not offered yet.
    const soon = travelLiveFrom(input({ events: [trip()], tiers: [tier({ sales_start_at: '2027-02-01T00:00:00Z' })] }))
    expect(soon.rooms).toEqual({ on: false, rows: [] })
    // A retired tier is not a room.
    expect(travelLiveFrom(input({ events: [trip()], tiers: [tier({ active: false })] })).rooms?.on).toBe(false)
  })
  it('reads the deposit from a Deposit tier and the day a Balance tier stops selling, and keeps both out of the rooms', () => {
    const tiers = [tier({}), tier({ id: 'dep', name: 'Deposit', price_cents: 30000, quantity: null }), tier({ id: 'bal', name: 'Balance', price_cents: 115000, quantity: null, sales_end_at: '2027-03-29T00:00:00Z' })]
    const bag = travelLiveFrom(input({ events: [trip()], tiers }))
    expect(bag.deposit).toEqual({ on: true, amount: '$300', due: 'Mon, Mar 29' })
    expect(bag.rooms?.rows.map((r) => r.name)).toEqual(['Shared room'])
    // The trip's own price is its cheapest room, never the deposit the reader folded in as the lowest tier (LIVE-3262).
    const folded = travelLiveFrom(input({ events: [trip({ priceLabel: 'From $300' })], tiers: [...tiers, tier({ id: 'p', name: 'Private room', price_cents: 195000 })] }))
    expect(folded.trips?.[0]?.priceLabel).toBe('From $1,450')
    expect(travelLiveFrom(input({ events: [trip({ priceLabel: 'From $300' })], tiers })).trips?.[0]?.priceLabel).toBe('$1,450')
    // A withheld price stays withheld, and a trip with no deposit keeps the reader's label.
    expect(travelLiveFrom(input({ events: [trip({ priceLabel: null })], tiers })).trips?.[0]?.priceLabel).toBeNull()
    expect(travelLiveFrom(input({ events: [trip({ priceLabel: 'From $900' })], tiers: [tiers[0]!] })).trips?.[0]?.priceLabel).toBe('From $900')
    // No balance day, or no deposit tier: no two-payment note.
    expect(travelLiveFrom(input({ events: [trip()], tiers: [tiers[0]!, tiers[1]!] })).deposit?.on).toBe(false)
    expect(travelLiveFrom(input({ events: [trip()], tiers: [tiers[0]!, tiers[2]!] })).deposit?.on).toBe(false)
  })
  it('turns the traveler form and arrival on only with a next trip, and reads no answer', () => {
    expect(travelLiveFrom(input({ questions: 3 })).travelerForm).toEqual({ on: false })
    const bag = travelLiveFrom(input({ events: [trip()], questions: 3 }))
    expect(bag.travelerForm).toEqual({ on: true })
    expect(bag.checkin).toEqual({ on: true })
    expect(travelLiveFrom(input({ events: [trip()], switches: { memberships: true, shop: true, qr: false } })).checkin).toEqual({ on: false })
  })
  it('prints how many went on a past trip, never the room it had', () => {
    const past = [{ id: 'p', slug: 'autumn', title: 'Autumn coast week', startsAt: '2026-10-05T15:00:00Z', endsAt: '2026-10-11T14:00:00Z', location: 'Pacific coast', going: 11, coverUrl: null, coverFocus: null }, { id: 'q', slug: null, title: 'First house', startsAt: '2026-05-01T15:00:00Z', endsAt: null, location: null, going: 0, coverUrl: null, coverFocus: null }]
    const bag = travelLiveFrom(input({ past }))
    expect(bag.past?.map((t) => [t.title, t.capacity, t.status])).toEqual([['Autumn coast week', 11, 'past'], ['First house', null, 'past']])
  })
  it('reads gift amounts, the shop and the plans from the Space rows, each behind its switch', () => {
    const products = [product({}), product({ id: 'g2', productKind: 'digital', title: 'Gift card 250', priceCents: 25000, metadata: { delivery: { mode: 'gift_card' } } }), product({ id: 'g1', productKind: 'digital', title: 'Gift card 100', priceCents: 10000, metadata: { delivery: { mode: 'gift_card' } } }), product({ id: 'x', status: 'draft' as never })]
    const bag = travelLiveFrom(input({ products, membershipTiers: [plan({}), plan({ id: 'm2', name: 'Old', isActive: false })] }))
    expect(bag.gift).toEqual({ on: true, amounts: ['$100', '$250'], href: '/market/g1' })
    expect(bag.shop?.rows.map((r) => [r.name, r.price, r.href])).toEqual([['Trip print', '$40', '/market/p1']])
    expect(bag.plans?.rows.map((r) => [r.name, r.price, r.href])).toEqual([['Alumni', '$9 / mo', '/spaces/longtable/memberships']])
    const off = travelLiveFrom(input({ products, membershipTiers: [plan({})], switches: { memberships: false, shop: false, qr: false } }))
    expect([off.gift, off.shop, off.plans]).toEqual([{ on: false, amounts: [], href: null }, { on: false, rows: [] }, { on: false, rows: [] }])
  })
  it('makes field notes from the posts the team wrote, first line as the title', () => {
    const posts = [{ id: 'n1', body: 'What we learned from the coast weeks\nFewer plans, longer dinners.', created_at: '2026-11-20T10:00:00Z' }, { id: 'n2', body: '  ', created_at: '2026-11-01T10:00:00Z' }]
    const bag = travelLiveFrom(input({ posts }))
    expect(bag.posts).toEqual({ on: true, rows: [{ id: 'n1', name: 'What we learned from the coast weeks', body: 'Fewer plans, longer dinners.', price: '', meta: 'Nov 20, 2026', href: '/spaces/longtable/community', image: null }] })
    expect(travelLiveFrom(input({ posts: null })).posts).toEqual({ on: false, rows: [] })
  })
  it('knows a page that carries a Travel block', () => {
    expect(docHasTravelBlocks({ content: [{ type: 'TravelHero', props: {} }] })).toBe(true)
    expect(docHasTravelBlocks({ content: [{ type: 'Travel404', props: {} }] })).toBe(true)
    expect(docHasTravelBlocks({ content: [{ type: 'NewWorldHero', props: {} }] })).toBe(false)
    expect(docHasTravelBlocks(null)).toBe(false)
  })
})

// LIVE-4910: a trip's own page reads its own rooms, deposit and counts in place of the next trip's.
describe('the Travel bag on a trip page', () => {
  const two = () => [trip(), trip({ id: 'e2', slug: 'desert', title: 'Desert week', startsAt: '2027-06-01T15:00:00Z', priceLabel: 'From $1,950' })]
  it('names the focused trip and counts it from the tiers it was read with', () => {
    const bag = travelLiveFrom(input({ events: two(), tiers: [tier({ sold: 6 }), tier({ id: 'b', quantity: 4, sold: 4 })], focus: 'desert' }))
    expect(bag.focus).toBe('e2')
    expect(bag.trips?.[1]).toMatchObject({ left: 0, status: 'soldout' })
    expect(bag.trips?.[0]?.left).toBeUndefined()
    expect(bag.rooms?.rows.every((r) => r.href === '/events/desert')).toBe(true)
  })
  it('ignores a focus that is not an upcoming trip, and sets none without one', () => {
    expect(travelLiveFrom(input({ events: two(), focus: 'gone' })).focus).toBeUndefined()
    expect(travelLiveFrom(input({ events: two() })).focus).toBeUndefined()
    expect(travelLiveFrom(input({ events: [trip({ isCancelled: true })], focus: 'coast-week' })).focus).toBeUndefined()
  })
})
