import { beforeEach, expect, it, vi } from 'vitest'

// The database lets one undo land. Only that one tells the lister (LIVE-4681).
const h = vi.hoisted(() => ({ outcomes: [] as string[], tell: vi.fn(async (..._args: unknown[]) => {}), allowed: true }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'staff' }) }))
vi.mock('@/lib/admin/guard', () => ({ authorizeAction: async () => { if (!h.allowed) throw new Error('not staff') } }))
vi.mock('@/lib/admin/audit', () => ({ logAdminAction: async () => {} }))
vi.mock('@/lib/marketplace/listing-restored-notice', () => ({ notifyListingRestored: h.tell }))
vi.mock('@/lib/commerce/reports', () => ({ putBackListing: async () => h.outcomes.shift() }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('next/navigation', () => ({ redirect: (p: string) => { throw new Error(`go ${p}`) } }))
vi.mock('@/lib/commerce/products', () => ({}))
vi.mock('@/lib/commerce/checkout', () => ({}))
vi.mock('@/lib/commerce/transfer-retry', () => ({}))
vi.mock('@/lib/commerce/fulfilment', () => ({}))
vi.mock('@/lib/commerce/disputes', () => ({}))
vi.mock('@/lib/commerce/reviews', () => ({}))
vi.mock('@/lib/platform-flags', () => ({}))
vi.mock('@/lib/marketplace/visibility', () => ({}))

const { putBackListingAction } = await import('./actions')

beforeEach(() => { h.tell.mockClear(); h.allowed = true })

it('tells the lister once when the button is pressed twice', async () => {
  h.outcomes = ['active', 'changed']
  const presses = await Promise.allSettled([putBackListingAction('bike', 'T1'), putBackListingAction('bike', 'T1')])
  expect(presses.map((p) => (p as PromiseRejectedResult).reason.message).sort()).toEqual([
    'go /admin/marketplace/reports?undo=active', 'go /admin/marketplace/reports?undo=changed',
  ])
  expect(h.tell.mock.calls).toEqual([['bike', 'active', 'staff']])
})
it('tells nobody when the caller is not staff', async () => {
  h.allowed = false
  await expect(putBackListingAction('bike', 'T1')).rejects.toThrow('not staff')
  expect(h.tell).not.toHaveBeenCalled()
})
