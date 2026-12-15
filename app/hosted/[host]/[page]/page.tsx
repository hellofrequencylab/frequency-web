import type { Metadata } from 'next'
import { markAnonymousRender } from '@/lib/core/anonymous-render'
import { notFound } from 'next/navigation'
import { SitePage, siteEventMetadata, siteJoinMetadata, siteJournalMetadata, siteMetadata, siteProductMetadata } from '@/components/sites/site-page'
import { redirectChapterToSpacePage, redirectMovedSubdomain, redirectSubdomainToLiveDomain, resolveHostedSpace } from '@/lib/sites/hosted'
import { SITE_EVENTS_SEGMENT, SITE_JOIN_SEGMENT, SITE_JOURNAL_SEGMENT, SITE_SHOP_SEGMENT, SPOTLIGHT_PAGE, readSiteItemPage } from '@/lib/sites/host'
import { HostedSpotlightPage, hostedSpotlightMetadata } from '@/components/spotlight/hosted-spotlight'

// One of a Space website's custom pages on the Space's own domain (PROG-E10 phase 2). proxy.ts
// rewrites `https://<domain>/<page>` here; a slug that is not a declared page 404s inside SitePage.
// CACHED PER SPACE (PROG-E10 phase 5, LIVE-784): ISR, the app/(public) pattern. The empty
// generateStaticParams renders each site on its first visit and caches it; the `site:<slug>` tag its
// Space read carries (lib/sites/site-cache.ts) is expired by the owner's saves and the publish switch.
// markAnonymousRender keeps every viewer read on the render from reaching for cookies.
// `spotlight` is the Space's Spotlight when this host serves it (LIVE-855, components/spotlight/hosted-spotlight.tsx),
// and otherwise falls through to SitePage like any page.
export const revalidate = 3600

export function generateStaticParams(): { host: string; page: string }[] {
  return []
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ host: string; page: string }>
}): Promise<Metadata> {
  const { host, page } = await params
  const space = await resolveHostedSpace(host)
  if (!space) return { title: 'Site', robots: { index: false } }
  // An item page (LIVE-3879): `/events/<slug>` reaches here as `events.<slug>` (lib/sites/host.ts siteItemPage).
  const item = readSiteItemPage(page)
  if (item) {
    if (item.kind === SITE_EVENTS_SEGMENT) return siteEventMetadata(space.slug, item.item)
    if (item.kind === SITE_JOURNAL_SEGMENT) return siteJournalMetadata(space.slug, item.item)
    if (item.kind === SITE_JOIN_SEGMENT) return siteJoinMetadata(space.slug, item.item)
    if (item.kind === SITE_SHOP_SEGMENT) return siteProductMetadata(space.slug, item.item)
    return { title: 'Not found', robots: { index: false } }
  }
  const spotlight = page === SPOTLIGHT_PAGE ? await hostedSpotlightMetadata(host, space) : null
  return spotlight ?? siteMetadata(space.slug, page)
}

export default async function HostedSitePage({
  params,
}: {
  params: Promise<{ host: string; page: string }>
}) {
  markAnonymousRender()
  const { host, page } = await params
  // An item page (LIVE-3879): `events.<slug>` is the site's `/events/<slug>`, drawn on the site with its join door.
  const item = readSiteItemPage(page)
  if (item && item.kind !== SITE_EVENTS_SEGMENT && item.kind !== SITE_JOIN_SEGMENT && item.kind !== SITE_SHOP_SEGMENT && item.kind !== SITE_JOURNAL_SEGMENT) notFound()
  const path = item ? `/${item.kind}/${item.item}` : `/${page}`
  const space = await resolveHostedSpace(host)
  if (!space) {
    // A Space that changed its handle (LIVE-3145): its old subdomain goes to the new one.
    await redirectMovedSubdomain(host, path)
    notFound()
  }
  // SCAN-896: a subdomain whose site lives on its own domain sends the visitor to the same page there.
  await redirectSubdomainToLiveDomain(host, space, path)
  // A product (LIVE-3882): `shop.<product id>` is the site's `/shop/<product id>`, bought on the page.
  if (item?.kind === SITE_SHOP_SEGMENT) return <SitePage slug={space.slug} pageSlug={SITE_SHOP_SEGMENT} productId={item.item} base="" />
  // A journal piece (LIVE-3883): `journal.<slug>` is the site's `/journal/<slug>`, read in the site's own chrome.
  if (item?.kind === SITE_JOURNAL_SEGMENT) return <SitePage slug={space.slug} pageSlug={SITE_JOURNAL_SEGMENT} journalSlug={item.item} base="" />
  // A membership join (LIVE-3880): `join.<tier id>` is the site's `/join/<tier id>`, paid on the page.
  if (item?.kind === SITE_JOIN_SEGMENT) return <SitePage slug={space.slug} pageSlug={SITE_JOIN_SEGMENT} joinTierId={item.item} base="" />
  if (item) return <SitePage slug={space.slug} pageSlug={SITE_EVENTS_SEGMENT} eventSlug={item.item} base="" />
  // A chapter's address is its Space page until it publishes a website of its own.
  await redirectChapterToSpacePage(host, space, `/${page}`)
  if (page === SPOTLIGHT_PAGE) {
    const spotlight = await HostedSpotlightPage({ host, space })
    if (spotlight) return spotlight
  }
  return <SitePage slug={space.slug} pageSlug={page} base="" />
}
