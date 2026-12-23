import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-4731: the cart, the checkout and the Sold out card all read an item's stock, and the editor had
// nowhere to type it. What reaches the writer is a whole number, or null for no limit.
const H = vi.hoisted(() => ({ update: vi.fn(async (_id: string, _patch: Record<string, unknown>) => {}) }))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'p1', webRole: 'member' }) }))
vi.mock('@/lib/spaces/store', () => ({
  getVisibleSpaceBySlug: async () => ({ id: 'space-1', slug: 'hearts', type: 'business', preferences: {} }),
  patchSpacePreferences: async () => true,
}))
vi.mock('@/lib/spaces/entitlements', () => ({
  resolveSpaceManageAccess: async () => ({ canManage: true }),
  getSpaceCapabilities: async () => ({ role: 'admin', canEditProfile: true }),
}))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: () => true }))
vi.mock('@/lib/spaces/types', () => ({ isConsoleSpaceType: () => true }))
vi.mock('@/lib/commerce/products', async (original) => ({
  ...(await original<object>()),
  productOwnerSpaceId: async () => 'space-1',
  updateProduct: H.update,
}))

import { paidPriceFloorSentence } from '@/lib/billing/paid-price-floor'
import { updateProductAction } from './shop-actions'

describe('an item’s stock', () => {
  beforeEach(() => H.update.mockClear())

  it.each([
    [12, 12],
    [0, 0],
    [2.9, 2],
    [null, null],
    [-3, null],
    [Number.NaN, null],
  ])('saves %s as %s', async (sent, saved) => {
    await updateProductAction('hearts', 'item-1', { stock: sent })
    expect(H.update).toHaveBeenCalledWith('item-1', { stock: saved })
  })

  it('leaves the count alone when the editor did not change it, so a sale made meanwhile still counts', async () => {
    await updateProductAction('hearts', 'item-1', { title: 'Block' })
    expect(H.update.mock.calls[0]?.[1]).not.toHaveProperty('stock')
  })
})

describe('a refused save says so', () => {
  beforeEach(() => H.update.mockReset())

  it('hands the price floor back as words for the form instead of throwing the page away', async () => {
    H.update.mockRejectedValueOnce(new Error(paidPriceFloorSentence('item')))
    expect(await updateProductAction('hearts', 'item-1', { priceCents: 200 })).toEqual({ error: paidPriceFloorSentence('item') })
  })

  it('never shows a database message', async () => {
    H.update.mockRejectedValueOnce(new Error('relation "x" violates'))
    expect(await updateProductAction('hearts', 'item-1', { title: 'Block' })).toEqual({ error: 'That did not save. Try again.' })
  })
})
