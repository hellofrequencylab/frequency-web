import { describe, expect, it } from 'vitest'
import { listingFacts, type ListingFactsInput } from './listing-facts'

const base: ListingFactsInput = {
  isService: false,
  productKind: 'physical',
  condition: 'new',
  category: 'Jewelry',
  delivery: 'ship',
  durationMin: null,
  cancellationWindowHours: null,
  canCheckout: true,
  sellerName: 'Copper Armory',
}

describe('listingFacts', () => {
  it('lists type, condition and category for a shipped product, with delivery cards', () => {
    const f = listingFacts(base)
    expect(f.details).toEqual([
      { label: 'Type', value: 'Shipped or handed over' },
      { label: 'Condition', value: 'New' },
      { label: 'Category', value: 'Jewelry' },
    ])
    expect(f.cardsTitle).toBe('Delivery and returns')
    expect(f.cards.map((c) => c.title)).toEqual(['Ships or hands over', 'Questions or returns'])
  })

  it('shows no delivery cards when the listing cannot check out', () => {
    expect(listingFacts({ ...base, canCheckout: false }).cards).toEqual([])
  })

  it('never gives a gift card a condition', () => {
    const f = listingFacts({ ...base, productKind: 'digital', delivery: 'gift_card', condition: 'new' })
    expect(f.details.find((d) => d.label === 'Condition')).toBeUndefined()
    expect(f.cards[0].title).toBe('Code by email')
  })

  it('gives a service its length and booking cards', () => {
    const f = listingFacts({ ...base, isService: true, productKind: 'service', durationMin: 60, cancellationWindowHours: 24, category: null })
    expect(f.details).toEqual([
      { label: 'Type', value: 'Service' },
      { label: 'Length', value: '60 minutes' },
    ])
    expect(f.cardsTitle).toBe('Booking and changes')
    expect(f.cards[1].body).toBe('Cancel for free up to 24 hours before your time.')
  })

  it('drops service cards when there is no checkout and no cancellation rule', () => {
    expect(listingFacts({ ...base, isService: true, productKind: 'service', canCheckout: false }).cards).toEqual([])
  })
})
