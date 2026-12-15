import { describe, expect, it } from 'vitest'
import { chargeablePrice, planServiceProduct, type LinkedProduct, type PricedService } from './service-product-sync'

// LIVE-2594: a price an owner types on a service takes payment at booking. The plan keeps the service's commerce
// product link in step with that price, and never touches a product another owner holds.

const SPACE = 'space-1'
const svc = (over: Partial<PricedService> = {}): PricedService => ({
  id: 's1', name: 'Reiki - 60 min', description: null, durationMinutes: 60, priceCents: 12000, productId: null, ...over,
})
const prod = (over: Partial<LinkedProduct> = {}): LinkedProduct => ({
  id: 'p1', ownerSpaceId: SPACE, priceCents: 12000, title: 'Reiki - 60 min', status: 'active', ...over,
})

describe('a priced service takes payment at booking', () => {
  it('creates and links a product for a priced service with none', () => {
    expect(planServiceProduct(SPACE, svc(), null)).toEqual({ kind: 'create' })
  })

  it('leaves a free service free', () => {
    expect(planServiceProduct(SPACE, svc({ priceCents: null }), null)).toEqual({ kind: 'none' })
    expect(planServiceProduct(SPACE, svc({ priceCents: 0 }), null)).toEqual({ kind: 'none' })
  })

  it('keeps the linked product in step with a new price or name, and turns it back on', () => {
    expect(planServiceProduct(SPACE, svc({ productId: 'p1', priceCents: 15000 }), prod())).toEqual({ kind: 'update', productId: 'p1', priceCents: 15000, title: 'Reiki - 60 min', activate: false })
    expect(planServiceProduct(SPACE, svc({ productId: 'p1' }), prod({ status: 'draft' }))).toEqual({ kind: 'update', productId: 'p1', priceCents: 12000, title: 'Reiki - 60 min', activate: true })
    expect(planServiceProduct(SPACE, svc({ productId: 'p1' }), prod())).toEqual({ kind: 'none' })
  })

  it('unlinks when the owner clears the price, so the service books free again', () => {
    expect(planServiceProduct(SPACE, svc({ productId: 'p1', priceCents: null }), prod())).toEqual({ kind: 'unlink' })
  })

  it('never touches a product this Space does not own, or one it cannot read', () => {
    expect(planServiceProduct(SPACE, svc({ productId: 'p1', priceCents: null }), prod({ ownerSpaceId: 'other' }))).toEqual({ kind: 'none' })
    expect(planServiceProduct(SPACE, svc({ productId: 'p1' }), null)).toEqual({ kind: 'none' })
  })

  it('charges only from the $3 floor', () => {
    expect(chargeablePrice(299)).toBe(false)
    expect(chargeablePrice(300)).toBe(true)
    expect(chargeablePrice(null)).toBe(false)
  })
})

// LIVE-3887: a price that is only shown (a set price paid in person, or a starting price) never takes payment.
describe('a price that is only shown takes no payment', () => {
  it('makes no product for a shown or a starting price', () => {
    expect(planServiceProduct(SPACE, svc({ priceMode: 'shown' }), null)).toEqual({ kind: 'none' })
    expect(planServiceProduct(SPACE, svc({ priceMode: 'from' }), null)).toEqual({ kind: 'none' })
  })

  it('unlinks the product when a paid price becomes one that is only shown', () => {
    expect(planServiceProduct(SPACE, svc({ productId: 'p1', priceMode: 'from' }), prod())).toEqual({ kind: 'unlink' })
    expect(planServiceProduct(SPACE, svc({ productId: 'p1', priceMode: 'shown' }), prod())).toEqual({ kind: 'unlink' })
  })

  it('still takes payment for a paid price, named or left unsaid', () => {
    expect(planServiceProduct(SPACE, svc({ priceMode: 'paid' }), null)).toEqual({ kind: 'create' })
    expect(planServiceProduct(SPACE, svc(), null)).toEqual({ kind: 'create' })
  })
})
