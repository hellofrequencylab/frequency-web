import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-4840: a rate row the store cannot read is refused in words. It used to be dropped, which left that place
// with no shipping price while the form looked saved.
const save = vi.hoisted(() => vi.fn())
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'owner', webRole: 'member' }) }))
vi.mock('@/lib/spaces/store', () => ({
  getVisibleSpaceBySlug: async () => ({ id: 'space-1', slug: 'hearts', type: 'business', preferences: {} }),
  patchSpacePreferences: vi.fn(),
}))
vi.mock('@/lib/spaces/entitlements', () => ({
  resolveSpaceManageAccess: async () => ({ canManage: true }),
  getSpaceCapabilities: async () => ({ role: 'admin', canEditProfile: true }),
}))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: () => true }))
vi.mock('@/lib/spaces/types', () => ({ isConsoleSpaceType: () => true }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }))
vi.mock('@/lib/commerce/cart-flag', () => ({ cartEnabled: () => true }))
vi.mock('@/lib/commerce/products', async (original) => ({ ...(await original<object>()), listSpaceCatalog: async () => [] }))
vi.mock('@/lib/commerce/shipping-profiles-store', () => ({ saveSpaceShippingProfile: save }))

import { saveShippingProfileAction } from './shop-actions'

function send(rows: [string, string, string][], name = 'Standard') {
  const fd = new FormData()
  fd.set('name', name)
  for (const [region, first, extra] of rows) {
    fd.append('rateRegion', region)
    fd.append('rateFirst', first)
    fd.append('rateAdditional', extra)
  }
  return saveShippingProfileAction('hearts', null, fd)
}

describe('saving shipping rates', () => {
  beforeEach(() => {
    save.mockReset().mockResolvedValue('ship-1')
  })

  it.each([
    ['a word for a price', [['US', 'five', '']], 'plain number'],
    ['a price below zero', [['US', '-5', '']], 'plain number'],
    ['an enormous price', [['US', '99999999', '']], 'plain number'],
    ['an extra price alone', [['US', '', '2']], 'first item price'],
    ['the same place twice', [['US', '5', ''], ['US', '6', '']], 'same place'],
  ] as [string, [string, string, string][], string][])('refuses %s', async (_name, rows, words) => {
    expect(await send(rows)).toEqual({ error: expect.stringContaining(words) })
    expect(save).not.toHaveBeenCalled()
  })

  it('saves good rows and skips blank ones', async () => {
    expect(await send([['US', '5.50', '2'], ['US', '', '']])).toEqual({ ok: true })
    expect(save.mock.calls[0][2].rates).toEqual([{ region: 'US', firstCents: 550, additionalCents: 200 }])
  })

  it('says so when the store refuses', async () => {
    save.mockRejectedValue(new Error('down'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await send([['US', '5', '']])).toEqual({ error: 'We could not save that. Try again in a moment.' })
  })
})
