import { beforeEach, describe, expect, it, vi } from 'vitest'
import { updateHousingListingAction } from './actions'

const mocks = vi.hoisted(() => ({ upsert: vi.fn(), owner: vi.fn(), write: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: () => ({ upsert: mocks.upsert }) }),
}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => 'member' }))
vi.mock('@/lib/marketplace/area-geocode', () => ({ approxCoordsForArea: async () => null }))
vi.mock('@/lib/discover', () => ({ listReadFailClosed: vi.fn() }))
vi.mock('@/lib/listing-seeder/seed-owner', () => ({ resolveSeedOwnerProfileId: vi.fn() }))
vi.mock('@/lib/listings', () => ({ listingOwnerId: mocks.owner, updateListing: mocks.write }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: (path: string) => { throw new Error(path) } }))

function save(precision: string) {
  const data = new FormData()
  data.set('title', 'Room')
  data.set('city', 'Vista')
  data.set('address_line', '123 Example')
  data.set('address_precision', precision)
  return updateHousingListingAction('room-1', null, data)
}

describe('housing detail changes', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.owner.mockResolvedValue('member')
    mocks.write.mockResolvedValue(true)
    mocks.upsert.mockResolvedValue({ error: null })
  })

  it('overwrites the old street with null when precision is reduced', async () => {
    await expect(save('exact')).rejects.toThrow(/^\/housing\/room-1$/)
    expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({ address_line: '123 Example' }))
    await expect(save('city')).rejects.toThrow(/^\/housing\/room-1$/)
    expect(mocks.upsert).toHaveBeenLastCalledWith(expect.objectContaining({
      listing_id: 'room-1', address_line: null, address_precision: 'city',
    }))
  })

  it('returns the owner to the existing listing after a rejected precision update', async () => {
    mocks.upsert.mockResolvedValue({ error: { message: 'private address' } })
    await expect(save('city')).rejects.toThrow('/housing/room-1/edit?save=partial')
  })

  it('provides the same recovery on a dropped connection', async () => {
    mocks.upsert.mockRejectedValue(new Error('network'))
    await expect(save('neighborhood')).rejects.toThrow('/housing/room-1/edit?save=partial')
  })

  it('says so when the listing itself did not save, and leaves the address alone', async () => {
    mocks.write.mockResolvedValue(false)
    expect(await save('exact')).toHaveProperty('error')
    expect(mocks.upsert).not.toHaveBeenCalled()
  })

  it('ignores another account before any writes', async () => {
    mocks.owner.mockResolvedValue('other')
    expect(await save('exact')).toHaveProperty('error')
    expect(mocks.write).not.toHaveBeenCalled()
    expect(mocks.upsert).not.toHaveBeenCalled()
  })
})
