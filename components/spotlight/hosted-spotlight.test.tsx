import { beforeEach, describe, expect, it, vi } from 'vitest'

// THE SPACE SPOTLIGHT ON A WEBSITE HOST follows the same switches as the page on Frequency: the publish switch,
// the Space being active, and (on the free subdomain only) a plan that takes payments. The real resolver, the real
// host rules and the real publish reader run here; the cached Space read, the payments answer and the page
// component are fakes. Every name is invented. Not a browser or a real domain: the routing above this component
// (proxy, app/hosted/[host]) is Path A's and is not exercised here.
const fx = vi.hoisted(() => ({
  spaces: new Map<string, Record<string, unknown>>(),
  pays: false,
  paymentChecks: 0,
}))

vi.mock('@/lib/sites/site-cache', () => ({ getSiteSpace: async (slug: string) => fx.spaces.get(slug) ?? null }))
vi.mock('@/lib/pricing/payments-gate', () => ({ spaceCanTakePayments: async () => ((fx.paymentChecks += 1), fx.pays) }))
vi.mock('@/lib/sites/site-booking', () => ({ readSiteBooking: async () => ({ takesBookings: false }) }))
vi.mock('@/lib/sites/shear-collective', () => ({ isShearCollectiveSite: () => false }))
vi.mock('@/lib/sites/editor/state', () => ({ publishedWebsiteSnapshot: () => null }))
vi.mock('@/lib/sites/house-theme', () => ({ SITE_BOOK_SLUG: 'book', SITE_CONTACT_SLUG: 'contact', siteServesContactPage: () => false }))
vi.mock('@/lib/spaces/active-space', () => ({ setActiveSpace: () => {} }))
vi.mock('@/lib/spaces/tagline', () => ({ readTagline: async () => 'A sample line' }))
vi.mock('./space-spotlight', () => ({ SpaceSpotlight: () => null }))

import type { Space } from '@/lib/spaces/types'
import { HostedSpotlightPage, hostedSpotlightMetadata } from './hosted-spotlight'

const SUBDOMAIN = 'sample-studio.frequencylocal.com'
const OWN_DOMAIN = 'samplestudio.example.test'
const SPOTLIGHT_HOST = `spotlight.${OWN_DOMAIN}`
const HOSTS = [SUBDOMAIN, OWN_DOMAIN, SPOTLIGHT_HOST]

const row = (published: boolean, id = 'space-1') => ({ id, slug: 'sample-studio', name: 'Sample Studio', plan: 'business', preferences: { spotlight: { published } } })
const resolved = row(true) as unknown as Space
/** What a visitor on this host gets: the page and its metadata, or nothing (the site route answers 404). */
async function serve(host: string) {
  const [page, meta] = [await HostedSpotlightPage({ host, space: resolved }), await hostedSpotlightMetadata(host, resolved)]
  expect(page === null).toBe(meta === null)
  return meta ? (meta.alternates?.canonical as string) : null
}

beforeEach(() => {
  fx.spaces = new Map([['sample-studio', row(true)]])
  fx.pays = true
  fx.paymentChecks = 0
})

describe('a Space Spotlight on its website hosts', () => {
  it('a published Spotlight on a paying plan answers on all three hosts, each with its own address', async () => {
    expect(await serve(SUBDOMAIN)).toBe(`https://${SUBDOMAIN}/spotlight`)
    expect(await serve(OWN_DOMAIN)).toBe(`https://${OWN_DOMAIN}/spotlight`)
    expect(await serve(SPOTLIGHT_HOST)).toBe(`https://${SPOTLIGHT_HOST}/`)
  })

  it('an unpublished Spotlight answers on none of them, twice', async () => {
    fx.spaces.set('sample-studio', row(false))
    for (let i = 0; i < 2; i++) for (const host of HOSTS) expect(await serve(host)).toBeNull()
  })

  it('unpublishing takes the page off every host on the next read, and publishing puts it back', async () => {
    for (const host of HOSTS) expect(await serve(host)).not.toBeNull()
    fx.spaces.set('sample-studio', row(false))
    for (const host of HOSTS) expect(await serve(host)).toBeNull()
    fx.spaces.set('sample-studio', row(true))
    for (const host of HOSTS) expect(await serve(host)).not.toBeNull()
  })

  it('a Space that is suspended or archived (the cached read answers nothing) has no Spotlight on any host', async () => {
    fx.spaces.clear()
    for (const host of HOSTS) expect(await serve(host)).toBeNull()
  })

  it('the free subdomain link needs a plan that takes payments; the own domain was already gated and is not asked again', async () => {
    fx.pays = false
    expect(await serve(SUBDOMAIN)).toBeNull()
    const asked = fx.paymentChecks
    expect(asked).toBeGreaterThan(0)
    expect(await serve(OWN_DOMAIN)).not.toBeNull()
    expect(await serve(SPOTLIGHT_HOST)).not.toBeNull()
    expect(fx.paymentChecks).toBe(asked)
  })

  it('a second Space now holding the same handle is not shown in place of the one this host resolved to', async () => {
    fx.spaces.set('sample-studio', row(true, 'space-2'))
    for (const host of HOSTS) expect(await serve(host)).toBeNull()
  })

  it('a host with a port and upper case is read as the same host', async () => {
    expect(await serve('Sample-Studio.FrequencyLocal.com:443')).toBe(`https://${SUBDOMAIN}/spotlight`)
  })
})
