import type { Space } from '@/lib/spaces/types'
import { SITE_BOOK_SLUG, SITE_CONTACT_SLUG, siteServesContactPage, type SiteLinkMap } from '@/lib/sites/house-theme'
import { readProfileData } from '@/lib/spaces/profile-data'
import { readSiteBooking } from '@/lib/sites/site-booking'
import { readProfilePages } from '@/lib/spaces/profile-pages'
import { readWebsitePublished } from '@/lib/spaces/website'
import { publishedWebsiteSnapshot } from '@/lib/sites/editor/state'
import { boundSiteDomain } from '@/lib/sites/site-domain'
import { siteBaseUrl } from '@/lib/sites/seo'
import { appOrigin } from '@/lib/sites/host'

// THE MAP FROM A SPACE'S FREQUENCY ADDRESSES TO ITS WEBSITE'S OWN PAGES (LIVE-3881). The site chrome builds it to keep its
// own links on the site (siteLocalHref); the Spotlight builds it to send every door back to the website once the Space
// has one (owner 2026-12-15: "On a space page with a website, all links from the spotlight should go back to the site,
// not Frequency"). One builder, so the two can never disagree about which page a Frequency path stands for.

/** The site's own page for a page slug: `base` for Home, `base/<slug>` otherwise. */
const pageHref = (base: string, slug: string) => `${base}/${slug}`

/** The link map for a site served at `siteBase` (`` on its own host, an absolute origin from anywhere else). */
export async function siteLinkMapFor(space: Space, siteBase: string): Promise<SiteLinkMap> {
  const booking = await readSiteBooking(space.id)
  const pages = publishedWebsiteSnapshot(space.preferences)?.pages ?? readProfilePages(space.preferences)
  return {
    origin: appOrigin(),
    slug: space.slug,
    siteBase,
    pages: pages.map((p) => p.slug),
    contactHref: siteServesContactPage(space.preferences) ? pageHref(siteBase, SITE_CONTACT_SLUG) : null,
    bookHref: booking.takesBookings ? pageHref(siteBase, SITE_BOOK_SLUG) : null,
    email: readProfileData(space.preferences).email?.trim() || null,
  }
}

/** The map toward a Space's LIVE website from anywhere off it (its Spotlight on Frequency or on spotlight.<domain>), with
 *  the site's absolute address as the base. Null when the Space has no published website: its doors keep Frequency. */
export async function liveSiteLinkMap(space: Space): Promise<SiteLinkMap | null> {
  if (!readWebsitePublished(space.preferences)) return null
  return siteLinkMapFor(space, siteBaseUrl(space.slug, await boundSiteDomain(space), appOrigin()))
}
