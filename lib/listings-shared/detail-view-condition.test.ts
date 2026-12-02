import { describe, expect, it } from 'vitest'
import type { CommerceProduct } from '@/lib/commerce/types'
import { listingDetailFromProduct } from './detail-view'

// LIVE-2726: a digital gift card showed "$20.00 · New" like a second-hand listing.
const product = (o: Partial<CommerceProduct>): CommerceProduct => ({
  id: 'p1', ownerKind: 'space', ownerProfileId: null, ownerSpaceId: 's1', entityId: 'e1', productKind: 'physical',
  vertical: 'shop', title: 'Gift Card - $20', description: null, images: [], priceCents: 2000, currency: 'usd',
  stock: null, category: null, status: 'active', bookingSpaceId: null, journeyPlanId: null, condition: 'new',
  marketPublished: true, tags: [], metadata: {}, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z',
  ...o,
})

describe('listing condition line', () => {
  it('shows New or Used on goods', () => {
    expect(listingDetailFromProduct(product({}), { isOwner: false, priceLabel: '$20.00' }).terms).toBe('New')
    expect(listingDetailFromProduct(product({ condition: 'used' }), { isOwner: false, priceLabel: '$20.00' }).terms).toBe('Used')
  })
  it('never calls a gift card, download or session new or used', () => {
    for (const productKind of ['digital', 'service'] as const) {
      expect(listingDetailFromProduct(product({ productKind }), { isOwner: false, priceLabel: '$20.00' }).terms).toBeNull()
    }
  })
})
