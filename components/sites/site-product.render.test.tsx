import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

// LIVE-3882: a product's page on a Space website. It draws the product as the design system's ProductCard beside the
// buy form, for an active product of THIS Space only, whatever the Market listing switch says.

const mocks = vi.hoisted(() => ({ getProduct: vi.fn(), listActiveVariants: vi.fn(async () => [] as unknown[]) }))
vi.mock('@/lib/commerce/products', () => ({ getProduct: mocks.getProduct }))
vi.mock('@/lib/commerce/variants', () => ({ listActiveVariants: mocks.listActiveVariants }))
vi.mock('@/lib/sites/site-shop-actions', () => ({ startSiteProductCheckout: vi.fn(), settleSiteProductOrder: vi.fn() }))
vi.mock('@/components/billing/checkout-panel', () => ({ default: () => null }))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND') } }))

import { SiteProduct, readSiteProduct } from './site-product'

const ID = '541c3871-27b3-4bea-b712-be2ba7ae4374'
const product = (over: Record<string, unknown> = {}) => ({
  id: ID, ownerKind: 'space', ownerProfileId: null, ownerSpaceId: 's1', entityId: 'e1', productKind: 'digital', vertical: 'shop', title: 'Scalp Spa package',
  description: 'Four Be Balanced scalp spas. Buy three, the fourth is ours. Saves $100.', images: [], priceCents: 38000, currency: 'usd', stock: null, category: 'Bodywork',
  status: 'active', bookingSpaceId: null, journeyPlanId: null, condition: null, marketPublished: false, tags: [], metadata: { delivery: { mode: 'link', url: 'https://example.com/visit' } },
  createdAt: '', updatedAt: '', ...over,
})
const variant = (id: string, name: string, priceCents: number, stock: number | null = null) => ({ id, productId: ID, name, options: {}, priceCents, stock, sku: null, sortOrder: 0, active: true, createdAt: '' })
const page = async () => renderToStaticMarkup(await SiteProduct({ spaceId: 's1', spaceSlug: 'shearkarma', productId: ID, brandName: 'Shear Karma', shopHref: '/shop' }))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getProduct.mockResolvedValue(product())
  mocks.listActiveVariants.mockResolvedValue([])
})

describe('SiteProduct', () => {
  it('draws a package off the Market as a card: monogram, tag, maker, price, saving and what it holds, with the buy form', async () => {
    const html = await page()
    expect(html).toContain(`data-site-product="${ID}"`)
    expect(html).toContain('data-kind="package"')
    expect(html).toContain('>SS<')
    expect(html).toContain('Scalp Spa package')
    expect(html).toContain('Shear Karma')
    expect(html).toContain('$380')
    expect(html).toContain('Saves $100')
    expect(html).toContain('Buy three, the fourth is ours')
    expect(html).toContain('Buy for $380')
    expect(html).toContain('type="email"')
    expect(html).toContain('href="/shop"')
    expect(html).not.toContain('frequencylocal.com')
    expect(html).not.toContain('/market/')
    expect(html).not.toContain('/sign-in')
  })

  it('offers a gift card\'s amounts, leaving out one that has run out', async () => {
    mocks.getProduct.mockResolvedValue(product({ title: 'Gift card', description: 'Sent by email with its code.', priceCents: 5000, metadata: { delivery: { mode: 'gift_card' } } }))
    mocks.listActiveVariants.mockResolvedValue([variant('v50', '$50', 5000), variant('v75', '$75', 7500), variant('v0', '$500', 50000, 0)])
    const html = await page()
    expect(html).toContain('data-kind="gift_card"')
    expect(html).toContain('Choose an amount')
    expect(html).toContain('From $50')
    expect(html).toContain('>$50<')
    expect(html).toContain('>$75<')
    expect(html).not.toContain('$500')
    expect(html).toContain('Buy for $50')
    expect(html).toContain('Gift card code sent by email after you pay.')
  })

  it('is not a page of the site for another Space\'s product, a draft, or a kind that needs an account', async () => {
    for (const p of [null, product({ ownerSpaceId: 'other' }), product({ status: 'draft' }), product({ status: 'archived' }), product({ productKind: 'service' }), product({ productKind: 'journey' })]) {
      mocks.getProduct.mockResolvedValue(p)
      expect(await readSiteProduct('s1', ID)).toBeNull()
      await expect(page()).rejects.toThrow('NOT_FOUND')
    }
  })

  it('says so when a tracked product has run out, with no form', async () => {
    mocks.getProduct.mockResolvedValue(product({ stock: 0 }))
    const html = await page()
    expect(html).toContain('sold out')
    expect(html).not.toContain('type="email"')
  })
})
