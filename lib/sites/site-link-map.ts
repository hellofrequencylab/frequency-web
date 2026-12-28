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
import { hasPage } from '@/lib/spaces/profile-pages'
import { SITE_GIVE_SLUG, readSiteGive } from '@/lib/sites/site-give'

// THE MAP FROM A SPACE'S FREQUENCY ADDRESSES TO ITS WEBSITE'S OWN PAGES (LIVE-3881). The site chrome builds it to keep its
// own links on the site (siteLocalHref); the Spotlight builds it to send every door back to the website once the Space
// has one (owner 2026-12-15: "On a space page with a website, all links from the spotlight should go back to the site,
// not Frequency"). One builder, so the two can never disagree about which page a Frequency path stands for.

/** The site's own page for a page slug: `base` for Home, `base/<slug>` otherwise. */
const pageHref = (base: string, slug: string) => `${base}/${slug}`

/** The page that holds the site's contact form (LIVE-3884): the first page whose document carries a role Contact block with
 *  its form on. A site with no reserved Contact page (the form is not on Home) still has a place to write in, so Book and
 *  Contact doors land there instead of leaving the site or vanishing. Null when no page holds a form. Pure. */
export function contactFormPageSlug(pages: readonly { slug: string; doc?: unknown }[]): string | null {
  for (const page of pages) {
    const content = page.doc && typeof page.doc === 'object' ? (page.doc as { content?: unknown }).content : null
    if (!Array.isArray(content)) continue
    const holds = content.some((b) => {
      const block = b && typeof b === 'object' ? (b as { type?: unknown; props?: { form?: unknown } }) : null
      return block?.type === 'RoleContact' && block.props?.form === true
    })
    if (holds) return page.slug
  }
  return null
}

/** The link map for a site served at `siteBase` (`` on its own host, an absolute origin from anywhere else). */
export async function siteLinkMapFor(space: Space, siteBase: string): Promise<SiteLinkMap> {
  const booking = await readSiteBooking(space.id)
  const pages: readonly { slug: string; doc?: unknown }[] = publishedWebsiteSnapshot(space.preferences)?.pages ?? readProfilePages(space.preferences)
  const formPage = siteServesContactPage(space.preferences) ? null : contactFormPageSlug(pages)
  // LIVE-4895: the site serves /give while the Space has an open fund that can take a gift. A page of the owner's own
  // named `give` (or labelled Give) stands instead, and the map then leaves Give to that page.
  const ownGive = pages.some((p) => p.slug === SITE_GIVE_SLUG || ('label' in p && typeof p.label === 'string' && p.label.trim().toLowerCase() === 'give')) || hasPage(space.preferences, SITE_GIVE_SLUG)
  const giveHref = !ownGive && (await readSiteGive(space.id)) ? pageHref(siteBase, SITE_GIVE_SLUG) : null
  return {
    origin: appOrigin(),
    slug: space.slug,
    siteBase,
    pages: pages.map((p) => p.slug),
    contactHref: siteServesContactPage(space.preferences) ? pageHref(siteBase, SITE_CONTACT_SLUG) : null,
    formHref: formPage ? (formPage === 'home' ? siteBase || '/' : pageHref(siteBase, formPage)) : null,
    bookHref: booking.takesBookings ? pageHref(siteBase, SITE_BOOK_SLUG) : null,
    giveHref,
    email: readProfileData(space.preferences).email?.trim() || null,
  }
}

/** The map toward a Space's LIVE website from anywhere off it (its Spotlight on Frequency or on spotlight.<domain>), with
 *  the site's absolute address as the base. Null when the Space has no published website: its doors keep Frequency. */
export async function liveSiteLinkMap(space: Space): Promise<SiteLinkMap | null> {
  if (!readWebsitePublished(space.preferences)) return null
  return siteLinkMapFor(space, siteBaseUrl(space.slug, await boundSiteDomain(space), appOrigin()))
}
