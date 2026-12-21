import { describe, expect, it, vi } from 'vitest'
import { collectiveSpaceLink, isShearCollectiveSite, shearCollectiveDestination } from './shear-collective'
import { hostedSitePages, hostedSitemapSlugs } from './hosted-crawl'

// Test the crawler's actual choice of pages, with both automatic guest pages available.
vi.mock('@/lib/sites/hosted', () => ({}))
vi.mock('@/lib/sites/site-cache', () => ({}))
vi.mock('@/lib/sites/site-domain', () => ({}))
vi.mock('@/lib/sites/house-theme', () => ({
  SITE_CONTACT_SLUG: 'contact', SITE_BOOK_SLUG: 'book', siteServesContactPage: () => true,
}))

const chrome = { name: 'Shear Karma Healing Collective', tagline: 'Healing Collective · Carlsbad, California' }
const website = {
  theme: 'Shear' as const, chrome,
  pages: ['home', 'practitioners', 'gatherings', 'workshops', 'rooms', 'memberships', 'shop', 'collective', 'visit', 'map'].map((slug) => ({
    slug, label: slug, comments: [], seo: { title: slug, description: '' }, doc: { root: { props: {} }, content: [] },
  })),
}
const preferences = { megaTheme: { theme: 'shear' }, siteStyle: { theme: 'shear' }, websiteEditor: { published: website } }

describe('Shear Karma Healing Collective public website', () => {
  it('requires the specific Space and published identity, and reverts with a different site', () => {
    expect(isShearCollectiveSite('shearkarma', website)).toBe(true)
    expect(isShearCollectiveSite('somewhere-else', website)).toBe(false)
    expect(isShearCollectiveSite('shearkarma', null)).toBe(false)
    expect(isShearCollectiveSite('shearkarma', { theme: 'Boutique', chrome })).toBe(false)
    expect(isShearCollectiveSite('shearkarma', { theme: 'Shear', chrome: { ...chrome, tagline: 'A different site' } })).toBe(false)
    expect(isShearCollectiveSite('shearkarma', { theme: 'Shear', chrome: { ...chrome, name: 'Another business' } })).toBe(false)
  })

  it('keeps all authored pages in the sitemap and llms index without adding the former forms', () => {
    const site = { slug: 'shearkarma', preferences }
    const slugs = website.pages.map((p) => p.slug)
    expect(hostedSitePages(site, true).map((p) => p.slug)).toEqual(slugs)
    expect(hostedSitemapSlugs(site, true)).toEqual(slugs)
    expect(hostedSitemapSlugs({ ...site, slug: 'someone-else' }, true)).toEqual([...slugs, 'contact', 'book'])
    expect(hostedSitemapSlugs({ slug: 'shearkarma', preferences: { ...preferences, websiteEditor: { published: { ...website, chrome: {}, pages: website.pages.slice(0, 2) } } } }, true)).toEqual([...slugs.slice(0, 2), 'contact', 'book'])
  })

  it('connects only the published Collective to its scheduler and practitioner membership', () => {
    expect(collectiveSpaceLink('shearkarma', website, 'practitioners')).toBe('https://shearkarma.frequencylocal.com/practitioners#appointments')
    expect(collectiveSpaceLink('shearkarma', website, 'memberships')).toBe('https://shearkarma.frequencylocal.com/memberships')
    expect(collectiveSpaceLink('other', website, 'memberships')).toBeNull()
    expect(collectiveSpaceLink('shearkarma', null, 'practitioners')).toBeNull()
    expect(collectiveSpaceLink('shearkarma', { ...website, pages: [] }, 'memberships')).toBeNull()
  })

  it('only retires the original public destinations', () => {
    expect(shearCollectiveDestination('book')).toBe('practitioners')
    expect(shearCollectiveDestination('spotlight')).toBe('gatherings')
    expect(shearCollectiveDestination('contact')).toBe('visit')
    expect(shearCollectiveDestination('join', 'efe47aad-fe7f-4e4d-bc3a-5df42a1c4a91')).toBe('memberships')
    expect(shearCollectiveDestination('shop', 'F508E362-3366-489B-9299-3675B2ACA86E')).toBe('shop')
    expect(shearCollectiveDestination('journal', 'journey-the-journey-9li5eb')).toBe('gone')
    for (const slug of ['confirm-booking', 'manage-booking', 'admin', ...website.pages.map((p) => p.slug)]) {
      expect(shearCollectiveDestination(slug)).toBeNull()
    }
    for (const slug of ['shop', 'join', 'events', 'journal']) {
      expect(shearCollectiveDestination(slug, 'bf7c2af0-9e86-4921-83a2-bc683b695e1f')).toBeNull()
    }
    expect(shearCollectiveDestination('events', 'journey-the-journey-9li5eb')).toBeNull()
  })
})
