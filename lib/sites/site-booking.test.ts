import { describe, it, expect, vi } from 'vitest'

// BOOK-027: a guest's booking links never land on the free <slug>.frequencylocal.com subdomain, which has no
// valid certificate. A bound custom domain keeps them on the website; anything else opens Frequency.

vi.mock('server-only', () => ({}))
let bound: string | null = null
vi.mock('@/lib/sites/site-domain', () => ({ boundSiteDomain: async () => bound }))
vi.mock('@/lib/sites/site-cache', () => ({ getSiteSpace: async () => ({ preferences: {} }) }))
vi.mock('@/lib/spaces/website', () => ({ readWebsitePublished: () => true }))
vi.mock('@/lib/sites/host', () => ({ appOrigin: () => 'https://frequencylocal.com' }))
vi.mock('@/lib/spaces/booking', () => ({ readPublicBookingSetup: async () => ({ services: [], windowCount: 0, timezone: 'UTC' }) }))

import { siteConfirmBookingUrl, siteManageBookingUrl, siteBookUrl } from './site-booking'

const space = { id: 's1', slug: 'hq' }

describe('guest booking links (BOOK-027)', () => {
  it('opens Frequency, not the free subdomain, when no domain is bound', async () => {
    bound = null
    expect(await siteConfirmBookingUrl(space, 'tok')).toBe('https://frequencylocal.com/spaces/hq/confirm-booking?token=tok')
    expect(await siteManageBookingUrl(space, 'tok')).toBe('https://frequencylocal.com/spaces/hq/manage-booking?token=tok')
    expect(await siteBookUrl(space)).toBe('https://frequencylocal.com/spaces/hq/book')
  })

  it("keeps a published website's own bound domain", async () => {
    bound = 'riveryoga.com'
    expect(await siteConfirmBookingUrl(space, 'tok')).toBe('https://riveryoga.com/confirm-booking?token=tok')
  })
})
