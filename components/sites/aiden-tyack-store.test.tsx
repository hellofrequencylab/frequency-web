// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { CommerceProduct } from '@/lib/commerce/types'
import { docHasLiveShopRoles, siteShopRowsFrom } from '@/lib/sites/new-world-live'
import { SiteProduct, readSiteProduct } from './site-product'
import { ProductCover } from '@/components/marketplace/product-cover'
import { ShopSource } from './editor/shop-source'

const send = vi.hoisted(() => vi.fn(async () => ({ ok: true })))
vi.mock('@/app/(main)/spaces/[slug]/contact-form-actions', () => ({ submitContactForm: send }))
vi.mock('@/lib/commerce/products', () => ({ getProduct: async () => piece }))
vi.mock('@/lib/commerce/variants', () => ({ listActiveVariants: async () => [] }))
vi.mock('./site-product-form', () => ({ SiteProductForm: () => <div>Payment controls</div> }))
vi.mock('./site-chrome', () => ({ SITE_CONTAINER: 'container' }))

const photo = 'https://example.com/cuff.webp'
const piece: CommerceProduct = {
  id: '541c3871-27b3-4bea-b712-be2ba7ae4374', ownerKind: 'space', ownerProfileId: null, ownerSpaceId: 's1', entityId: 'e1', productKind: 'physical', vertical: 'shop',
  title: 'Brass Stud Cuff', description: 'Chestnut leather\n\nHandmade to order.', images: [photo], priceCents: 8500, currency: 'usd', stock: null,
  category: 'Bracelets', status: 'active', bookingSpaceId: null, journeyPlanId: null, condition: null, marketPublished: false, tags: [],
  metadata: { delivery: { mode: 'ship' }, siteCard: { image: photo, alt: 'Cuff on the bench', focus: '60% 70%', badge: 'No. 012' } },
  createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z',
}
const props = { spaceId: 's1', spaceSlug: 'aidentyack', brandName: 'Aiden Tyack', productId: piece.id, shopHref: '/shop' }

describe('the workshop catalog', () => {
  it('renders the same local workshop photo in the catalog without an external optimizer request', () => {
    const path = '/sites/aiden-tyack/photos/cuff-tan-brass-stud.webp'
    const html = renderToStaticMarkup(<ProductCover image={'https://aidentyack.com' + path} group="products" sizes="64px" />)
    const src = new DOMParser().parseFromString(html, 'text/html').querySelector('img')?.getAttribute('src')
    expect(src).toBeTruthy()
    const url = new URL(src!, 'https://frequencylocal.com')
    expect(url.origin).toBe('https://frequencylocal.com')
    expect(url.searchParams.get('url') ?? url.pathname).toBe(path)
  })

  it('uses the active product, including its crop, material and category, and drops stale photo data on replacement', () => {
    const rows = siteShopRowsFrom([piece, { ...piece, status: 'draft' }])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ name: piece.title, category: 'Bracelets', price: '$85', alt: 'Cuff on the bench', focus: '60% 70%', edition: 'No. 012', body: 'Chestnut leather', path: '/shop/' + piece.id })
    expect(siteShopRowsFrom([{ ...piece, images: ['https://example.com/new.webp'] }])[0]).toMatchObject({ alt: piece.title, focus: '' })
    expect(docHasLiveShopRoles({ content: [{ type: 'RoleHero', props: { cardHref: '~/shop/' + piece.id } }] })).toBe(true)
  })

  it('keeps the setup link in the editor and routes an inquiry with its product name to this workshop', async () => {
    const settings = '/spaces/aidentyack/settings/shop'
    const editor = renderToStaticMarkup(<ShopSource metadata={{ workshop: 'needs_setup' }} href={settings} />)
    expect(editor).toContain('Stripe setup')
    expect(editor).toContain(settings)
    const node = await SiteProduct({ ...props, workshopInquiry: true })
    const host = document.createElement('div')
    const root = createRoot(host)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    try {
      act(() => root.render(node))
      expect(host.querySelector('[data-site-checkout]')).toBeNull()
      expect(host.textContent).not.toMatch(/Stripe|Payment controls/)
      expect(host.querySelector('h1')?.textContent).toBe(piece.title)
      const form = host.querySelector('form')!
      await act(async () => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
      expect(send).toHaveBeenCalledWith(expect.objectContaining({ slug: props.spaceSlug, message: 'Topic: Brass Stud Cuff\n\n', optIn: false }))
    } finally {
      act(() => root.unmount())
      vi.unstubAllGlobals()
    }
  })

  it('retains the regular checkout and refuses another space’s product', async () => {
    expect(renderToStaticMarkup(await SiteProduct(props))).toContain('Payment controls')
    expect(await readSiteProduct('s2', piece.id)).toBeNull()
  })
})
