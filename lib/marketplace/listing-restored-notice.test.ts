import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NOTIFICATION_REGISTRY } from '@/lib/notifications/registry'
import { notificationHref } from '@/lib/notifications/href'

const LISTING = '11111111-1111-4111-8111-111111111111'
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown> | null>,
  readError: null as null | { message: string },
  route: vi.fn(async (..._args: unknown[]) => ({})),
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const api = {
        select: () => api,
        eq: () => api,
        maybeSingle: async () => (h.readError ? { data: null, error: h.readError } : { data: h.tables[table] ?? null, error: null }),
      }
      return api
    },
  }),
}))
vi.mock('@/lib/notifications/router', () => ({ routeNotification: h.route }))

const { notifyListingRestored } = await import('./listing-restored-notice')

beforeEach(() => {
  h.route.mockReset()
  h.readError = null
  h.tables = { market_listings: { title: 'Bike', author_id: 'lister' } }
})

describe('telling a lister their listing was put back', () => {
  it('tells a Classifieds lister it is live, and the bell opens the listing', async () => {
    await notifyListingRestored(LISTING, 'active', 'staff')
    expect(h.route).toHaveBeenCalledTimes(1)
    const [event, to, ctx] = h.route.mock.calls[0] as unknown as ['listing.restored', unknown, Parameters<(typeof NOTIFICATION_REGISTRY)['listing.restored']['render']>[0]]
    expect(event).toBe('listing.restored')
    expect(to).toEqual({ profileId: 'lister' })
    expect(ctx.body).toBe('We reviewed "Bike" again and undid the takedown. It is live again.')
    const { inapp, push } = NOTIFICATION_REGISTRY['listing.restored'].render(ctx)
    expect(push?.url).toBe(`/classifieds/${LISTING}`)
    expect(notificationHref({ id: 'n', type: inapp!.type, reference_type: inapp!.referenceType!, reference_id: inapp!.referenceId!, body: inapp!.body, read_at: null, created_at: '', actor: null })).toBe(`/classifieds/${LISTING}`)
  })
  it.each([['closed', 'still closed'], ['claimed', 'marked as taken']] as const)('never says a %s listing is live', async (outcome, words) => {
    h.tables = { listings: { title: 'Room', owner_profile_id: 'host' } }
    await notifyListingRestored(LISTING, outcome, 'staff')
    const ctx = h.route.mock.calls[0]![2] as { body: string; url: string; referenceType: string }
    expect(ctx).toMatchObject({ url: `/housing/${LISTING}`, referenceType: 'housing_listing' })
    expect(ctx.body).toContain(words)
    expect(ctx.body).not.toContain('live again')
  })
  it('says nothing for an undo that did not land, a listing with no lister, or staff restoring their own', async () => {
    await notifyListingRestored(LISTING, 'changed', 'staff')
    await notifyListingRestored(LISTING, 'gone', 'staff')
    await notifyListingRestored(LISTING, 'active', 'lister')
    h.tables = { market_listings: { title: 'Bike', author_id: null } }
    await notifyListingRestored(LISTING, 'active', 'staff')
    expect(h.route).not.toHaveBeenCalled()
  })
  it('never throws when the read or the send fails', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    h.readError = { message: 'offline' }
    await expect(notifyListingRestored(LISTING, 'active', 'staff')).resolves.toBeUndefined()
    h.readError = null
    h.route.mockRejectedValueOnce(new Error('queue down'))
    await expect(notifyListingRestored(LISTING, 'active', 'staff')).resolves.toBeUndefined()
    expect(quiet).toHaveBeenCalledTimes(2)
    quiet.mockRestore()
  })
})
