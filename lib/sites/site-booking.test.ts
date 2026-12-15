import { describe, it, expect, vi } from 'vitest'

// BOOK-027: a guest's booking links never land on a free <slug>.frequencylocal.com subdomain that has no valid
// certificate. LIVE-3887: a website stands alone, so once the free address loads over https the links stay on
// it. A bound custom domain keeps them on the website; anything else opens Frequency.

vi.mock('server-only', () => ({}))
let bound: string | null = null
let served: string | null = null
let published = true
vi.mock('@/lib/sites/site-address', () => ({ servedFreeAddress: async () => served }))
vi.mock('@/lib/sites/site-domain', () => ({ boundSiteDomain: async () => bound }))
vi.mock('@/lib/sites/site-cache', () => ({ getSiteSpace: async () => ({ preferences: {} }) }))
vi.mock('@/lib/spaces/website', () => ({ readWebsitePublished: () => published }))
vi.mock('@/lib/sites/host', () => ({ appOrigin: () => 'https://frequencylocal.com' }))
vi.mock('@/lib/spaces/booking', () => ({ readPublicBookingSetup: async () => ({ services: [], windowCount: 0, timezone: 'UTC' }) }))

import { siteConfirmBookingUrl, siteManageBookingUrl, siteBookUrl } from './site-booking'

const space = { id: 's1', slug: 'hq' }

describe('guest booking links (BOOK-027)', () => {
  it('opens Frequency, not the free subdomain, when no domain is bound and the subdomain does not load', async () => {
    bound = null
    served = null
    published = true
    expect(await siteConfirmBookingUrl(space, 'tok')).toBe('https://frequencylocal.com/spaces/hq/confirm-booking?token=tok')
    expect(await siteManageBookingUrl(space, 'tok')).toBe('https://frequencylocal.com/spaces/hq/manage-booking?token=tok')
    expect(await siteBookUrl(space)).toBe('https://frequencylocal.com/spaces/hq/book')
  })

  it("keeps a published website's own bound domain", async () => {
    bound = 'riveryoga.com'
    expect(await siteConfirmBookingUrl(space, 'tok')).toBe('https://riveryoga.com/confirm-booking?token=tok')
  })

  it("stays on a published website's free subdomain once it loads (LIVE-3887)", async () => {
    bound = null
    served = 'shearkarma.frequencylocal.com'
    published = true
    const shear = { id: 's2', slug: 'shearkarma' }
    expect(await siteConfirmBookingUrl(shear, 't/k')).toBe('https://shearkarma.frequencylocal.com/confirm-booking?token=t%2Fk')
    expect(await siteManageBookingUrl(shear, 'tok')).toBe('https://shearkarma.frequencylocal.com/manage-booking?token=tok')
    expect(await siteBookUrl(shear)).toBe('https://shearkarma.frequencylocal.com/book')
  })

  it('opens Frequency for an unpublished website, whatever its subdomain answers', async () => {
    bound = null
    served = 'shearkarma.frequencylocal.com'
    published = false
    expect(await siteBookUrl({ id: 's2', slug: 'shearkarma' })).toBe('https://frequencylocal.com/spaces/shearkarma/book')
    published = true
  })
})
