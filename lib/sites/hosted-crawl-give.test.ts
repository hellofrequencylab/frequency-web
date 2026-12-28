import { describe, expect, it, vi } from 'vitest'
import { hostedSitePages, hostedSitemapSlugs } from './hosted-crawl'

// THE GIVE PAGE IN THE SITE'S SITEMAP AND LLMS.TXT (LIVE-4932). A published site whose fund is open serves /give, so its
// crawler files list it; a site with no open fund, or with a page of its own named Give, does not get a second one.
vi.mock('@/lib/sites/hosted', () => ({}))
vi.mock('@/lib/sites/site-cache', () => ({}))
vi.mock('@/lib/sites/site-domain', () => ({}))
vi.mock('@/lib/sites/site-give', () => ({ SITE_GIVE_SLUG: 'give' }))
vi.mock('@/lib/sites/house-theme', () => ({ SITE_CONTACT_SLUG: 'contact', SITE_BOOK_SLUG: 'book', siteServesContactPage: () => false }))

const page = (slug: string, label = slug) => ({ slug, label, comments: [], seo: { title: label, description: '' }, doc: { root: { props: {} }, content: [] } })
// The published-site shape lib/sites/shear-collective.test.ts uses (stub theme matches the worn site theme).
const site = (pages: ReturnType<typeof page>[]) => ({ slug: 'blue-door', preferences: { megaTheme: { theme: 'shear' }, siteStyle: { theme: 'shear' }, websiteEditor: { published: { theme: 'Shear' as const, chrome: {}, pages } } } })

describe('Give in the crawler files (LIVE-4932)', () => {
  it('lists Give after Book when the fund is open', () => {
    expect(hostedSitemapSlugs(site([page('home'), page('about')]), true, true)).toEqual(['home', 'about', 'book', 'give'])
    expect(hostedSitePages(site([page('home')]), false, true).at(-1)).toEqual({ slug: 'give', label: 'Give' })
  })
  it('leaves it out when the fund is closed', () => {
    expect(hostedSitemapSlugs(site([page('home')]), false, false)).toEqual(['home'])
  })
  it('never adds a second Give beside the owner\'s own', () => {
    expect(hostedSitemapSlugs(site([page('home'), page('give')]), false, true)).toEqual(['home', 'give'])
    expect(hostedSitemapSlugs(site([page('home'), page('donate', 'Give')]), false, true)).toEqual(['home', 'donate'])
  })
})
