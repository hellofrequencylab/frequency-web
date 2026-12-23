import { beforeEach, describe, expect, it, vi } from 'vitest'

// A maker edits their own Market listing (LIVE-4824): only theirs, and a refusal says why.
const h = vi.hoisted(() => ({ me: 'maker' as string | null, owner: 'maker', updateProduct: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))
vi.mock('next/headers', () => ({ cookies: vi.fn(), headers: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => h.me, getCallerProfile: vi.fn() }))
vi.mock('@/lib/commerce/checkout', () => ({ createCommerceCheckout: vi.fn() }))
vi.mock('@/lib/ai/listing-copy', () => ({ draftListingCopy: vi.fn() }))
vi.mock('@/lib/ai/vera/create-entity', () => ({ proposeAndConfirmCreate: vi.fn() }))
vi.mock('@/lib/commerce/products', () => ({
  createProduct: vi.fn(), setProductStatus: vi.fn(), deleteProduct: vi.fn(), journeySlugForProduct: vi.fn(),
  productOwnerProfileId: async () => h.owner,
  updateProduct: h.updateProduct,
}))

import { updateMyProductAction } from '@/app/(main)/marketplace/commerce-actions'
import { sellingPriceError } from '@/lib/billing/paid-price-floor'

const form = (over: Record<string, string> = {}) => {
  const fd = new FormData()
  for (const [k, v] of Object.entries({ title: 'Mug', price: '28.50', category: 'Kitchen', description: ' Blue ', images: '["a/1.jpg"]', ...over })) fd.set(k, v)
  return fd
}

beforeEach(() => {
  h.me = 'maker'
  h.owner = 'maker'
  h.updateProduct.mockReset().mockResolvedValue(undefined)
})

describe('editing my own listing', () => {
  it('saves only the words, price, category and photos', async () => {
    expect(await updateMyProductAction('p1', null, form({ status: 'active', condition: 'new' }))).toEqual({ saved: true })
    expect(h.updateProduct).toHaveBeenCalledWith('p1', { title: 'Mug', priceCents: 2850, category: 'Kitchen', description: 'Blue', images: ['a/1.jpg'] })
  })

  it.each([['another member', 'other'], ['a visitor', null]])('refuses %s', async (_who, me) => {
    h.me = me
    expect(await updateMyProductAction('p1', null, form())).toHaveProperty('error')
    expect(h.updateProduct).not.toHaveBeenCalled()
  })

  it.each([{ title: ' ' }, { price: '-1' }, { price: 'abc' }])('refuses %o before writing', async (bad) => {
    expect(await updateMyProductAction('p1', null, form(bad as unknown as Record<string, string>))).toHaveProperty('error')
    expect(h.updateProduct).not.toHaveBeenCalled()
  })

  it('passes on the price floor and hides a database message', async () => {
    const floor = sellingPriceError(100, 'item', null)
    expect(floor).toBeTruthy()
    h.updateProduct.mockRejectedValueOnce(new Error(floor!))
    expect(await updateMyProductAction('p1', null, form({ price: '1' }))).toEqual({ error: floor })
    h.updateProduct.mockRejectedValueOnce(new Error('relation missing'))
    expect((await updateMyProductAction('p1', null, form())).error).not.toContain('relation')
  })
})
