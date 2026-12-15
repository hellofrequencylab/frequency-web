import { describe, it, expect } from 'vitest'
import type { CommerceProduct, CommerceVariant } from '@/lib/commerce/types'
import { isPackageProduct, productMark, siteProductFacts, siteProductPath, siteProductPrice, SITE_PRODUCT_ID_RE } from './site-shop'

const product = (over: Partial<CommerceProduct> = {}): CommerceProduct => ({
  id: '541c3871-27b3-4bea-b712-be2ba7ae4374', ownerKind: 'space', ownerProfileId: null, ownerSpaceId: 's1', entityId: 'e1', productKind: 'digital', vertical: 'shop',
  title: 'Scalp Spa package', description: 'Four Be Balanced scalp spas. Buy three, the fourth is ours. Saves $100.', images: [], priceCents: 38000, currency: 'usd', stock: null,
  category: 'Bodywork & Massage', status: 'active', bookingSpaceId: null, journeyPlanId: null, condition: null, marketPublished: false, tags: [],
  metadata: { delivery: { mode: 'link', url: 'https://example.com/visit' } }, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', ...over,
})
const variant = (name: string, priceCents: number | null, active = true): CommerceVariant => ({ id: `v-${name}`, productId: 'p', name, options: {}, priceCents, stock: null, sku: null, sortOrder: 0, active, createdAt: '2026-12-01T00:00:00Z' })

describe('the website shop, the pure half (LIVE-3882)', () => {
  it('reads a package: the tag, the saving as its badge, and what it holds', () => {
    const f = siteProductFacts(product())
    expect(f.kind).toBe('package')
    expect(f.tag).toBe('Package')
    expect(f.body).toBe('Four Be Balanced scalp spas')
    expect(f.includes).toEqual(['Buy three, the fourth is ours'])
    expect(f.badge).toBe('Saves $100')
    expect(f.price).toBe('$380')
    expect(f.mark).toBe('SS')
  })

  it('lets contents and a length the owner stored win over the sentences', () => {
    const f = siteProductFacts(product({ title: 'The Journey', tags: ['Package'], description: 'Three months of soul work.', metadata: { includes: ['12 x 75 minute sessions', ' ', 'The Empowered Within package'], duration: '3 months' } }))
    expect(f.kind).toBe('package')
    expect(f.includes).toEqual(['12 x 75 minute sessions', 'The Empowered Within package'])
    expect(f.duration).toBe('3 months')
    expect(f.body).toBe('Three months of soul work')
  })

  it('reads a gift card with its amounts as "From" the lowest', () => {
    const gift = product({ title: 'Gift card', description: 'A gift card, sent by email with its code.', priceCents: 5000, metadata: { delivery: { mode: 'gift_card' } } })
    const f = siteProductFacts(gift, [variant('$50', 5000), variant('$75', 7500), variant('$200', 20000), variant('$10', 1000, false)])
    expect(f.kind).toBe('gift_card')
    expect(f.tag).toBe('Gift card')
    expect(f.price).toBe('From $50')
    expect(f.includes).toEqual([])
    expect(f.body).toBe('A gift card, sent by email with its code.')
    expect(f.mark).toBe('GC')
  })

  it('prints one price when every option costs the same, and Free at zero', () => {
    expect(siteProductPrice({ priceCents: 2000, currency: 'usd' }, [variant('S', null), variant('M', null)])).toBe('$20')
    expect(siteProductPrice({ priceCents: 0, currency: 'usd' })).toBe('Free')
  })

  it('keeps a plain product plain', () => {
    const f = siteProductFacts(product({ title: 'Hair oil', description: 'Cold pressed.', metadata: {} }))
    expect(f.kind).toBe('product')
    expect(f.tag).toBe('')
    expect(f.body).toBe('Cold pressed.')
    expect(isPackageProduct({ title: 'Packaged tea', tags: [], metadata: {} })).toBe(false)
  })

  it('names the product page and accepts only a product id in it', () => {
    expect(siteProductPath('541c3871-27b3-4bea-b712-be2ba7ae4374')).toBe('/shop/541c3871-27b3-4bea-b712-be2ba7ae4374')
    expect(SITE_PRODUCT_ID_RE.test('541c3871-27b3-4bea-b712-be2ba7ae4374')).toBe(true)
    expect(SITE_PRODUCT_ID_RE.test('not-a-product')).toBe(false)
    expect(productMark('  the   journey ')).toBe('TJ')
    expect(productMark('')).toBe('')
  })
})
