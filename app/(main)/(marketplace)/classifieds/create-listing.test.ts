import { beforeEach, expect, it, vi } from 'vitest'
import { createListingAction } from './actions'

const { viewer, open, insert, from } = vi.hoisted(() => {
  const insert = vi.fn(() => ({ select: () => ({ maybeSingle: async () => ({ data: { id: 'post' } }) }) }))
  return { viewer: vi.fn(), open: vi.fn(), insert, from: vi.fn(() => ({ insert })) }
})
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: viewer }))
vi.mock('@/lib/discover', () => ({}))
vi.mock('@/lib/listing-seeder/seed-owner', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from }) }))
vi.mock('@/lib/marketplace/listing-access', () => ({ areaOpenToCaller: open }))
vi.mock('@/lib/marketplace/area-geocode', () => ({}))
vi.mock('@/lib/ai/listing-copy', () => ({}))
vi.mock('@/lib/ai/writing-coach', () => ({}))
vi.mock('@/lib/ai/vera/create-entity', () => ({
  proposeAndConfirmCreate: async ({ commit }: { commit: () => Promise<unknown> }) => ({
    data: await commit(),
  }),
}))
beforeEach(() => {
  vi.clearAllMocks()
  viewer.mockResolvedValue('member')
  open.mockResolvedValue(true)
})
it.each(['offer', 'lend', 'free'] as const)(
  'writes one %s listing for the signed-in author',
  async (kind) => {
    expect(await createListingAction({ kind, title: '  Tent ' })).toEqual({ data: { id: 'post' } })
    expect(from).toHaveBeenCalledTimes(1)
    expect(from).toHaveBeenCalledWith('market_listings')
    expect(insert).toHaveBeenCalledTimes(1)
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ author_id: 'member', title: 'Tent', kind, price_note: null }),
    )
  },
)
it('refuses signed-out posts and a held board without writing', async () => {
  viewer.mockResolvedValueOnce(null)
  expect(await createListingAction({ title: 'Tent' })).toHaveProperty('error')
  open.mockResolvedValueOnce(false)
  expect(await createListingAction({ title: 'Tent' })).toHaveProperty('error')
  expect(from).not.toHaveBeenCalled()
})
