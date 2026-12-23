import { beforeEach, describe, expect, it, vi } from 'vitest'

// What a visitor and a lister see while an operator holds an area back, and after a listing closes.
const h = vi.hoisted(() => ({
  off: [] as string[], flagsDown: false, status: 'active', me: 'host' as string | null, writes: [] as string[], refuse: null as null | { code: string; message: string },
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      let update: string | null = null
      const rows = () => {
        if (table === 'platform_flags') return h.flagsDown ? { data: null, error: { message: 'down' } } : { data: h.off.map((a) => ({ key: `marketplace_${a}_published`, value: false })), error: null }
        if (table === 'housing_listings') return { data: [{ listing_id: 'city', address_precision: 'city' }, { listing_id: 'near', address_precision: 'neighborhood' }], error: null }
        return { data: [{ id: 'room', owner_profile_id: 'host', title: 'Room', status: h.status, taken_down_at: null }], error: null }
      }
      const api: Record<string, unknown> = {
        select: () => api, eq: () => api, order: () => api, limit: () => api, in: async () => rows(),
        maybeSingle: async () => ({ ...rows(), data: rows().data?.[0] ?? null }),
        update: (v: { status: string }) => { update = v.status; return api },
        then: (ok: (v: unknown) => unknown) => {
          if (update) { if (h.refuse) return Promise.resolve({ error: h.refuse }).then(ok); h.writes.push(update) }
          return Promise.resolve(rows()).then(ok)
        },
      }
      return api
    },
  }),
}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => h.me, getCallerProfile: async () => null }))
vi.mock('@/lib/staff', () => ({ getStaffMember: async () => null }))
vi.mock('@/lib/listing-seeder/seed-owner', () => ({ resolveSeedOwnerProfileId: async () => null }))
vi.mock('@/lib/marketplace', async () => ({
  ...(await vi.importActual<object>('@/lib/marketplace-core')),
  getListing: async () => ({ id: 'bike', title: 'Bike', status: 'active', images: [], details: [], kind: 'offer', author: null, created_at: '2026-01-01' }),
}))
vi.mock('@/lib/marketplace/listing-comments', () => ({ getListingComments: async () => [] }))
vi.mock('@/lib/marketplace/listing-offers', () => ({ getHighestOfferCents: async () => null }))
vi.mock('@/components/templates/listing-detail-template', () => ({ ListingDetailTemplate: () => null }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('404') }, redirect: (p: string) => { throw new Error(`go ${p}`) } }))
vi.mock('@/lib/ai/vera/create-entity', () => ({ proposeAndConfirmCreate: async () => { h.writes.push('create'); return { error: 'stop' } } }))
vi.mock('@/lib/marketplace/area-geocode', () => ({ approxCoordsForArea: async () => null }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({}) }))

const page = async () => (await import('@/app/(public)/classifieds/[id]/page')).default({ params: Promise.resolve({ id: 'bike' }) })
const actions = await import('@/app/(main)/marketplace/actions')

beforeEach(() => { Object.assign(h, { off: [], flagsDown: false, status: 'active', me: 'host', writes: [], refuse: null }) })

describe('an area an operator holds back', () => {
  it('has no public listing page, and has one again once it is on', async () => {
    h.off = ['market']
    await expect(page()).rejects.toThrow('404')
    h.off = ['housing']
    await expect(page()).resolves.toBeTruthy()
  })
  it('an unreadable switch fails the render, so the cached page stays and no 404 is stored', async () => {
    h.flagsDown = true
    await expect(page()).rejects.toThrow('switches unavailable')
  })
})

describe('the lister runs their own home', () => {
  it('closes and reopens it; nobody else can', async () => {
    expect(await actions.setHousingStatusAction('room', 'closed')).not.toHaveProperty('error')
    h.me = 'someone'
    expect(await actions.setHousingStatusAction('room', 'active')).toHaveProperty('error')
    expect(await actions.deleteHousingListingAction('room')).toHaveProperty('error')
    expect(h.writes).toEqual(['closed'])
  })
  it('says why a listing staff took down stays closed', async () => {
    h.refuse = { code: 'P0001', message: 'This listing was taken down after a report and cannot be reopened.' }
    expect(await actions.setHousingStatusAction('room', 'active')).toMatchObject({ error: expect.stringContaining('Contact support') })
  })
  it('finds a closed listing in their own list', async () => {
    h.status = 'closed'
    const { listMyListings } = await import('./my-listings')
    expect(await listMyListings('host', 'housing')).toMatchObject([{ status: 'closed', editHref: '/housing/room/edit' }])
  })
})

it('a home board sends a rounded point, coarser still for a lister who chose city only', async () => {
  const { housingBoardCoords } = await import('@/lib/listings/housing')
  const home = (id: string) => ({ id, latitude: 33.036987, longitude: -117.291982 }) as never
  const at = await housingBoardCoords([home('city'), home('near'), home('unknown')])
  expect([at.get('city'), at.get('near'), at.get('unknown')]).toEqual([{ lat: 33, lng: -117.3 }, { lat: 33.04, lng: -117.29 }, { lat: 33, lng: -117.3 }])
})
