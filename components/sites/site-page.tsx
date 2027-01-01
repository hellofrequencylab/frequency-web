import { siteThemeStylesheet } from './site-theme-stylesheet'
import { Suspense } from 'react'
import Link from 'next/link'
import { PRIVATE_THEME_SITES, readSitePageStyle, servicesDials, siteRootDials, siteLook, siteDials, siteLookOverrides } from '@/lib/theme/site-style'
import { themeEditor } from '@/lib/themes/editor-dials'
import { notFound, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { ArrowRight, Radio } from 'lucide-react'
import { readHeaderCtaPreference, resolveHeaderCta } from '@/lib/spaces/header-cta'
import { HOUSE_NAV, SITE_ACCOUNT_SLUG, SITE_BOOK_SLUG, SITE_CONTACT_SLUG, siteServesContactPage, siteLocalHref, withoutAccentMarks, type SiteLinkMap } from '@/lib/sites/house-theme'
import { readProfileData } from '@/lib/spaces/profile-data'
import { isEmptyServicesPage } from '@/lib/sites/empty-services'
import { readSiteBooking } from '@/lib/sites/site-booking'
import { SiteBooking } from '@/components/sites/site-booking'
import { readBookingPolicy } from '@/lib/spaces/booking-terms'
import { siteLinkMapFor } from '@/lib/sites/site-link-map'
import { SiteEvent, readSiteEvent } from '@/components/sites/site-event'
import { workshopPayments } from '@/lib/sites/workshop-payments'
import { SiteProduct, readSiteProduct } from '@/components/sites/site-product'
import { SiteJournal } from '@/components/sites/site-journal'
import { SITE_JOURNAL_PATH, docHasLibraryRole, siteJournalRows } from '@/lib/sites/site-journal'
import { loadSiteJournal, readSiteJournalEntry } from '@/lib/sites/site-journal-load'
import { docRecordingIds } from '@/lib/sites/site-recordings'
import { loadSiteRecordings } from '@/lib/sites/site-recordings-load'
import { SiteJoin, readSiteJoinTier } from '@/components/sites/site-join'
import { SiteGive } from '@/components/sites/site-give'
import { SITE_GIVE_SLUG, readSiteGive } from '@/lib/sites/site-give'
import { bookingDepositsLive } from '@/lib/spaces/booking'
import { buildHouseContact, buildHouseHome, HouseHome } from '@/components/sites/house-home'
import { HouseBlock } from '@/components/sites/house-sections'
import { getSiteSpace } from '@/lib/sites/site-cache'
import { siteRenderStyle } from '@/lib/sites/site-render-style'
import { defaultAccentForType, defaultPrimaryCtaLabel } from '@/lib/spaces/profile-config'
import { hasPage, readPageDoc, readProfilePages, HOME_SLUG } from '@/lib/spaces/profile-pages'
import { readSiteHero, readWebsitePublished } from '@/lib/spaces/website'
import { mensworkSeason } from '@/lib/theme/menswork'
import { networkScheme } from '@/lib/theme/network'
import { NETWORK_FONT_CLASS } from '@/components/sites/network-fonts'
import { TEMPLE_FONT_CLASS } from '@/components/sites/temple-fonts'
import { TEMPLE_CSS } from '@/components/sites/temple-css'
import { TEMPLE_KIT_CSS } from '@/components/sites/temple-kit-css'
import { MIDNIGHT_FONT_CLASS } from '@/components/sites/midnight-fonts'
import { MIDNIGHT_CSS } from '@/components/sites/midnight-css'
import { NETWORK_KIT_CSS } from '@/components/sites/network-kit-css'
import { NETWORK_KIT_FONT_CLASS } from '@/components/sites/network-kit-fonts'
import { networkKitScheme } from '@/lib/theme/network-kit'
import { DESIGNER_FONT_CLASS } from '@/components/sites/designer-fonts'
import { DESIGNER_CSS } from '@/components/sites/designer-css'
import { FREE_HUMAN_FONT_CLASS } from '@/components/sites/free-human-fonts'
import { FREE_HUMAN_CSS } from '@/components/sites/free-human-css'
import { NEW_WORLD_CSS } from '@/components/sites/new-world-css'
import { NEW_WORLD_DIALS_CSS } from '@/components/sites/new-world-dials-css'
import { NEW_WORLD_FONT_CLASS } from '@/components/sites/new-world-fonts'
import { CYBERWITCH_CSS } from '@/components/sites/cyberwitch-css'
import { CYBERWITCH_FONT_CLASS } from '@/components/sites/cyberwitch-fonts'
import { MINDLESS_CSS } from '@/components/sites/mindless-css'
import { MINDLESS_FONT_CLASS } from '@/components/sites/mindless-fonts'
import { AIDEN_TYACK_CSS } from '@/components/sites/aiden-tyack-css'
import { AIDEN_TYACK_FONT_CLASS } from '@/components/sites/aiden-tyack-fonts'
import { aidenTyackScheme } from '@/lib/theme/aiden-tyack'
import { CRAFTSMAN_CSS } from '@/components/sites/craftsman-css'
import { craftsmanScheme } from '@/lib/theme/craftsman'
import { JUV_CSS } from '@/components/sites/jack-up-the-vibe-css'
import { JUV_FONT_CLASS } from '@/components/sites/jack-up-the-vibe-fonts'
import { juvScheme } from '@/lib/theme/jack-up-the-vibe'
import { SHEAR_CSS } from '@/components/sites/shear-css'
import { SHEAR_FONT_CLASS } from '@/components/sites/shear-fonts'
import { shearScheme } from '@/lib/theme/shear'
import { BOUTIQUE_CSS } from '@/components/sites/boutique-css'
import { BOUTIQUE_FONT_CLASS } from '@/components/sites/boutique-fonts'
import { boutiqueScheme } from '@/lib/theme/boutique'
import { COWORK_CSS } from '@/components/sites/cowork-css'
import { MELD_FONT_CLASS } from '@/components/sites/meld-fonts'
import { coworkScheme } from '@/lib/theme/cowork'
import { CELESTIAL_CSS } from '@/components/sites/celestial-css'
import { ALLOY_CSS } from '@/components/sites/alloy-css'
import { celestialSiteSeason } from '@/lib/theme/celestial'
import { TRAVEL_CSS } from '@/components/sites/travel-css'
import { TRAVEL_FONT_CLASS } from '@/components/sites/travel-fonts'
import { DanielTyackPublicPage, danielTyackMeta, danielTyackPageOf } from '@/components/sites/daniel-tyack-public'
import { CopperArmoryPublicPage, copperArmoryPageOf } from '@/components/sites/copper-armory-public'
import { copperArmoryMeta } from '@/components/sites/copper-armory-pages'
import { AlloyPublicPage, alloyPageOf } from '@/components/sites/alloy-public'
import { alloyMetal } from '@/lib/theme/alloy'
import { ALLOY_FONT_CLASS } from '@/components/sites/alloy-fonts'
import { alloyMeta } from '@/components/sites/alloy-pages'
import { MeldPublicPage, meldMeta, meldPageOf } from '@/components/sites/meld-public'
import { HofContactPage, HofPublicPage, hofMeta, hofPageOf } from '@/components/sites/hearts-on-fire-public'
import { CelestialTablePublicPage, ctMeta, ctPageOf } from '@/components/sites/celestial-table-public'
import { CelestialPublicPage, celestialMeta, celestialPageOf } from '@/components/sites/celestial-public'
import { SERVICES_SITE_CSS } from '@/components/sites/services-css'
import { SERVICES_FONT_CLASS } from '@/components/sites/services-fonts'
import { NETWORK_BLOCK_CSS, NETWORK_CSS, docHasNetworkBlocks } from '@/components/sites/network-css'
import { contractSkinCss } from '@/components/sites/contract-skin-css'
import { isForeignFamily, skinFamiliesIn } from '@/lib/sites/skin-family'
import { seasonOf } from '@/lib/theme/astrology-wheel'
import { WILDHEART_FONT_CLASS } from '@/components/sites/wildheart-fonts'
import { AccentScope } from '@/components/spaces/accent-scope'
import { SpaceLanding } from '@/components/spaces/space-landing'
import { ProfileBodySkeleton } from '@/components/spaces/profile-body-skeleton'
import { SiteChrome, SITE_CONTAINER, siteHref, type SiteLink } from '@/components/sites/site-chrome'
import { headerLogoSlot, readHeaderLogo, readSiteMenu, resolveSiteMenu, type MenuCatalogEntry } from '@/lib/spaces/site-menu'
import { spaceCanUseFullWebsite } from '@/lib/spaces/entitlements'
import { MENSWORK_CSS } from '@/components/sites/menswork-css'
import { WILDHEART_CSS } from '@/components/sites/wildheart-css'
import { FREQUENCY_PAGE_CSS } from '@/components/sites/frequency-page-css'
import { MensworkPage, mensworkNowLine } from '@/components/sites/menswork-page'
import { planMensworkPage, type MwBlock } from '@/lib/sites/menswork-page'
import { loadMensworkLive } from '@/lib/sites/menswork-data'
import { loadSpacePageDoc } from '@/lib/spaces/page-doc'
import { withVisibleBlocks } from '@/lib/page-editor/templates/space-blocks'
import { buttonClasses } from '@/components/ui/button'
import { markAnonymousRender } from '@/lib/core/anonymous-render'
import { setActiveSpace } from '@/lib/spaces/active-space'
import { SpaceProfileModules } from '@/components/widgets/space-profile/space-profile-modules'
import { toProfileContext } from '@/lib/spaces/profile-modules'
import { readTagline } from '@/lib/spaces/tagline'
import { parseEntityLayout, type EntityLayout } from '@/lib/entity-blocks/layout'
import { legacyViewOf } from '@/lib/entity-blocks/node-ops'
import type { Space } from '@/lib/spaces/types'
import { appOrigin } from '@/lib/sites/host'
import { getLoyaltyProgram, loyaltyEnabled } from '@/lib/loyalty/store'
import { nearbyLine } from '@/lib/loyalty/nearby'
import { siteBaseUrl, sitePageUrl } from '@/lib/sites/seo'
import { boundSiteDomain } from '@/lib/sites/site-domain'
import { siteAdminHandoffPath } from '@/lib/sites/site-admin-pass'
import { siteAdminNavLinks } from '@/components/sites/site-admin-bar'
import { SITE_CALENDAR_SLUG, SitePublicCalendar } from '@/components/sites/site-public-calendar'
import { JsonLd } from '@/components/json-ld'
import { config as editorConfig } from '@/lib/page-editor/config'
import { collectiveDisplay } from '@/components/sites/shear-collective-display'
import collectiveStyle from '@/components/sites/shear-collective.module.css'
import { isShearCollectiveSite, shearCollectiveDestination } from '@/lib/sites/shear-collective'
import { publishedWebsiteSnapshot, resolveWebsiteChrome, resolveWebsiteChromeCta } from '@/lib/sites/editor/state'
import { refreshAssetRefUrls } from '@/lib/library/resolve-refs'
import { loadWebsiteFeatures } from '@/lib/sites/editor/live-data'
import { docHasLivePlanRoles, docHasLiveShopRoles, docHasNewWorldBlocks, docHasNewWorldWall } from '@/lib/sites/new-world-live'
import { loadNewWorldLive } from '@/lib/sites/new-world-live-load'
import { travelChromeOf } from '@/lib/sites/travel-chrome'
import { docHasTravelBlocks } from '@/lib/sites/travel-live-from'
import { loadTravelLive } from '@/lib/sites/travel-live-load'
import { TRAVEL_TRIP_PAGE, travelTripFocus } from '@/lib/sites/travel-trip-page'
import { websiteThemeVars, WEBSITE_TOKEN_CSS } from '@/lib/sites/editor/theme'
import { getSpaceContentData, getSpaceSeriesRows, getSpaceUpcomingEvents } from '@/lib/spaces/content-data'
import { ShearCollectiveMap } from '@/components/sites/shear-collective-map'
import { CollectiveAppointments } from '@/components/sites/collective-appointments'
import { practitioners } from '@/lib/sites/collective-week'
import { RoomPanel } from '@/components/sites/room-panel'
import { WebsiteDocument } from '@/components/sites/website-document'
import { NetworkAccount, NetworkSearch, type SearchItem } from '@/components/sites/network-header-tools'
import { siteEntitySchema } from '@/lib/jsonld'
import { resolveSiteHeaderBrand } from '@/lib/sites/site-brand'
import { SiteMemberBadge } from '@/components/sites/site-member-badge'
import { SiteAccount } from '@/components/sites/site-account'
import { isLocalSiteProjection, projectLocalSiteSpace } from '@/lib/sites/local-site-projection'
import { readSiteFooter, siteFooterFor } from '@/lib/sites/site-footer'
import { badgeRemovalHeld, effectiveFooterBadge, readFooterBadge } from '@/lib/sites/site-badge'

// THE EXTERNAL SPACE WEBSITE (ADR-508 U4-B, PROG-E10 phase 1). The Space's own website, served on its
// free subdomain (`<slug>.frequencylocal.com`, LIVE-782), on its own domain once connected, and at
// /sites/<slug> inside a slim site chrome with no Frequency app shell.
//
// THE HOUSE THEME (owner ask 2026-10-07: the "Daniel Tyack Site v4" design is the default look of every
// Space website). Home is the Space's own Home blocks, in the owner's order, each drawn as a themed section
// (components/sites/house-home.tsx); a block the theme does not style keeps the Space page's own render in a
// plain band. Every word, photo and link comes from the Space: its block fields, Hero settings, header
// button, offerings, memberships, FAQ and contact details. The Space's brand accent and page theme carry
// through (AccentScope), so the site wears the owner's color and, once chosen, their faces. A custom page
// renders its own page doc through SpaceLanding, here with an anonymous viewer. Left out on purpose,
// because they are Frequency's and not the owner's: the app shell and Frequency menu, the sign-in and BETA
// cards, Follow and Share, and owner tools. With no viewer (markAnonymousRender), every member and owner
// check resolves false.
//
// FAIL-CLOSED twice: the Space is resolved with an ANONYMOUS viewer, so a Private Space 404s and this
// route never confirms one exists; and the site only renders once the owner has published it
// (preferences.websitePublished, written by setWebsitePublished). An unpublished site shows a friendly
// Coming soon page that points back to the Space on Frequency, so a shared link never dead-ends.
//
// CACHED (PROG-E10 phase 5, LIVE-784). The routes are ISR and the Space row comes through getSiteSpace,
// cached under `site:<slug>`; the owner's saves and the publish switch expire it (lib/sites/site-cache.ts),
// so the publish gate below is re-decided on the first request after a toggle.
//
// INDEXABLE ONCE PUBLISHED (PROG-E10 phase 4, LIVE-783). A published site is its own site to a search
// engine: its canonical is the Space's bound domain when it has one, else its free `<slug>.frequencylocal.com`
// subdomain (lib/sites/seo.ts siteBaseUrl), and its title,
// description, share card and favicon come from the Space's brand. The /spaces/<slug> profile points
// its canonical at the domain too (lib/spaces/profile-metadata.ts), so the two copies never compete.
// An unpublished site, a Private Space and an unknown page all stay noindex.
//
// THE BOOK PAGE (LIVE-835, owner ask 2026-10-07: "If someone clicks book, that happens through the site.").
// `/book` (SITE_BOOK_SLUG, a reserved page slug like `contact`) is served once the Space takes bookings
// (lib/sites/site-booking.ts) and 404s otherwise. A visitor books there with a name and an email, through the
// guest-mode picker (components/sites/site-booking.tsx), and is never sent to Frequency.

/** An event page on the site (LIVE-3879): the event's title under the site's name, on the site's own canonical. Indexed
 *  only for the hosting Space's own events; another host's event is not this site's page. */
export async function siteEventMetadata(slug: string, eventSlug: string): Promise<Metadata> {
  const space = await projectLocalSiteSpace(await getSiteSpace(slug))
  if (!space || !readWebsitePublished(space.preferences)) return { title: 'Site', robots: { index: false } }
  const brandName = resolveSiteHeaderBrand(space, publishedWebsiteSnapshot(space.preferences)).name
  const read = await readSiteEvent(space.slug, eventSlug)
  if (!read?.own) return { title: { absolute: brandName }, robots: { index: false } }
  const title = `${read.event.title} | ${brandName}`
  const description = (read.event.description ?? '').replace(/\s+/g, ' ').trim().slice(0, 155) || `${read.event.title} at ${brandName}.`
  const siteBase = siteBaseUrl(space.slug, await boundSiteDomain(space), appOrigin())
  const canonical = `${siteBase}/events/${read.event.slug}`
  return {
    title: { absolute: title },
    description,
    alternates: { canonical },
    robots: { index: true, follow: true },
    openGraph: { title, description, url: canonical, siteName: brandName, type: 'article' },
    ...(space.brandLogoUrl ? { icons: { icon: [{ url: space.brandLogoUrl }], apple: [{ url: space.brandLogoUrl }] } } : {}),
  }
}

/** A product's page on the site (LIVE-3882): the product's name under the site's name. Not indexed: an owner may keep a
 *  product unlisted and still sell it from the site, so the page is a door and never a search result. */
export async function siteProductMetadata(slug: string, productId: string): Promise<Metadata> {
  const space = await projectLocalSiteSpace(await getSiteSpace(slug))
  if (!space || !readWebsitePublished(space.preferences)) return { title: 'Site', robots: { index: false } }
  const website = publishedWebsiteSnapshot(space.preferences)
  const brandName = resolveSiteHeaderBrand(space, website).name
  if (isShearCollectiveSite(space.slug, website) && shearCollectiveDestination('shop', productId)) return { title: { absolute: brandName }, robots: { index: false } }
  const product = await readSiteProduct(space.id, productId)
  return {
    title: { absolute: product ? `${product.title} | ${brandName}` : brandName },
    robots: { index: false, follow: true },
    ...(space.brandLogoUrl ? { icons: { icon: [{ url: space.brandLogoUrl }], apple: [{ url: space.brandLogoUrl }] } } : {}),
  }
}

/** A journal piece on the site (LIVE-3883): its title under the site's name, on the site's own canonical. Indexed: it
 *  is the Space's own published writing, and this page is where it is read. */
export async function siteJournalMetadata(slug: string, journalSlug: string): Promise<Metadata> {
  const space = await projectLocalSiteSpace(await getSiteSpace(slug))
  if (!space || !readWebsitePublished(space.preferences)) return { title: 'Site', robots: { index: false } }
  const website = publishedWebsiteSnapshot(space.preferences)
  const brandName = resolveSiteHeaderBrand(space, website).name
  if (isShearCollectiveSite(space.slug, website) && shearCollectiveDestination('journal', journalSlug)) return { title: { absolute: brandName }, robots: { index: false } }
  const entry = await readSiteJournalEntry(space.id, journalSlug)
  if (!entry) return { title: { absolute: brandName }, robots: { index: false } }
  const title = `${entry.title} | ${brandName}`
  const description = entry.excerpt.slice(0, 155) || `${entry.title}, from ${brandName}.`
  const siteBase = siteBaseUrl(space.slug, await boundSiteDomain(space), appOrigin())
  const canonical = `${siteBase}/${SITE_JOURNAL_PATH}/${entry.slug}`
  return {
    title: { absolute: title },
    description,
    alternates: { canonical },
    robots: { index: true, follow: true },
    openGraph: { title, description, url: canonical, siteName: brandName, type: 'article', ...(entry.image ? { images: [{ url: entry.image }] } : {}) },
    ...(space.brandLogoUrl ? { icons: { icon: [{ url: space.brandLogoUrl }], apple: [{ url: space.brandLogoUrl }] } } : {}),
  }
}

/** A membership's join page on the site (LIVE-3880): the plan's name under the site's name. Not indexed: it is a door,
 *  not content, and its plan is listed on the site's own memberships page. */
export async function siteJoinMetadata(slug: string, tierId: string): Promise<Metadata> {
  const space = await projectLocalSiteSpace(await getSiteSpace(slug))
  if (!space || !readWebsitePublished(space.preferences)) return { title: 'Site', robots: { index: false } }
  const website = publishedWebsiteSnapshot(space.preferences)
  const brandName = resolveSiteHeaderBrand(space, website).name
  if (isShearCollectiveSite(space.slug, website) && shearCollectiveDestination('join', tierId)) return { title: { absolute: brandName }, robots: { index: false } }
  const tier = await readSiteJoinTier(space.id, tierId)
  return {
    title: { absolute: tier ? `Join ${tier.name} | ${brandName}` : brandName },
    robots: { index: false, follow: true },
    ...(space.brandLogoUrl ? { icons: { icon: [{ url: space.brandLogoUrl }], apple: [{ url: space.brandLogoUrl }] } } : {}),
  }
}

export async function siteMetadata(slug: string, pageSlug: string = HOME_SLUG): Promise<Metadata> {
  const space = await projectLocalSiteSpace(await getSiteSpace(slug))
  if (!space) return { title: 'Site', robots: { index: false } }
  if (isLocalSiteProjection(space)) return { title: { absolute: 'The Group · Local draft preview' }, robots: { index: false, follow: false } }
  // The Space's brand, with the published website's own name over it (lib/sites/site-brand.ts, LIVE-699).
  const website = readWebsitePublished(space.preferences) ? publishedWebsiteSnapshot(space.preferences) : null
  const brandName = resolveSiteHeaderBrand(space, website).name
  if (!readWebsitePublished(space.preferences)) {
    return { title: `${brandName} website coming soon`, robots: { index: false } }
  }
  if (isShearCollectiveSite(space.slug, website) && shearCollectiveDestination(pageSlug)) return { title: { absolute: brandName }, robots: { index: false } }
  const websitePage = website?.pages.find((p) => p.slug === pageSlug) ?? null
  // The private Daniel Tyack kit draws its own seven pages (LIVE-3162), saved in the website or not.
  const kitTheme = readSitePageStyle(space.preferences, pageSlug).theme
  const kitPage = danielTyackPageOf(kitTheme, space.slug, pageSlug)
  // The private Conscious Copper Armory kit names its own pages too (LIVE-3171).
  const copperPage = copperArmoryPageOf(kitTheme, space.slug, pageSlug)
  // The public Alloy kit (the forge's twin) names the same pages under the Space's own name.
  const alloyPage = alloyPageOf(kitTheme, space.slug, pageSlug)
  // The private Meld kit names its own six pages (LIVE-3383).
  const meldPage = meldPageOf(kitTheme, space.slug, pageSlug)
  // The private Hearts on Fire kit names its own six pages (owner 2026-12-10).
  const hofPage = hofPageOf(kitTheme, space.slug, pageSlug)
  // The private Celestial Table kit names its own two pages: home and the next feast (owner 2026-12-10).
  const ctPage = ctPageOf(kitTheme, space.slug, pageSlug)
  // The public Celestial theme draws the design's own home and next-feast pages too, under the Space's name (LIVE-4348).
  const celPage = celestialPageOf(kitTheme, pageSlug)
  const kitMeta = kitPage ? danielTyackMeta(kitPage) : copperPage ? copperArmoryMeta(copperPage) : alloyPage ? alloyMeta(alloyPage, brandName, space.tagline) : meldPage ? meldMeta(meldPage) : hofPage ? hofMeta(hofPage) : ctPage ? ctMeta(ctPage) : celPage ? celestialMeta(celPage, brandName) : null
  const page = (kitMeta ? { slug: pageSlug, label: kitMeta.title } : null) ??
    websitePage ??
    readProfilePages(space.preferences).find((p) => p.slug === pageSlug) ??
    (pageSlug === SITE_CONTACT_SLUG && siteServesContactPage(space.preferences) ? { slug: SITE_CONTACT_SLUG, label: 'Contact' } : null) ??
    (pageSlug === SITE_BOOK_SLUG && (await readSiteBooking(space.id)).takesBookings ? { slug: SITE_BOOK_SLUG, label: 'Book' } : null) ??
    (pageSlug === SITE_GIVE_SLUG && (await readSiteGive(space.id)) ? { slug: SITE_GIVE_SLUG, label: 'Give' } : null) ??
    (pageSlug === SITE_ACCOUNT_SLUG && readSitePageStyle(space.preferences, pageSlug).theme === 'temple' ? { slug: SITE_ACCOUNT_SLUG, label: 'Your house' } : null)
  if (!page) return { title: { absolute: brandName }, robots: { index: false } }
  // The account page is the reader's own: never indexed.
  if (page.slug === SITE_ACCOUNT_SLUG) return { title: { absolute: `Your house | ${brandName}` }, robots: { index: false, follow: false } }
  const title = kitMeta?.title || websitePage?.seo.title.trim() || (page.slug === HOME_SLUG ? brandName : `${page.label} | ${brandName}`)
  const description = kitMeta?.description || websitePage?.seo.description.trim() || siteDescription(space, brandName, page.slug)
  const siteBase = siteBaseUrl(space.slug, await boundSiteDomain(space), appOrigin())
  const canonical = sitePageUrl(siteBase, page.slug)
  // LIVE-870 + SCAN-1614: a website on its own host shares its designed card (app/hosted/[host]/opengraph-image),
  // the logo, name and headline over the cover (Menswork in its own look, every other theme the neutral
  // website card). A site served under a Frequency path shares the cover photo, else the logo.
  const card = /^https:\/\/[^/]+$/.test(siteBase) ? `${siteBase}/opengraph-image` : null
  const shareImage = card ?? (space.coverImageUrl || space.brandLogoUrl || null)
  const images = shareImage ? [card ? { url: card, width: 1200, height: 630, alt: brandName } : { url: shareImage, alt: brandName }] : undefined
  return {
    // `absolute` so the root layout's "| Frequency" template never brands somebody's own website.
    title: { absolute: title },
    description,
    alternates: { canonical },
    robots: { index: true, follow: true },
    openGraph: { title, description, url: canonical, siteName: brandName, type: 'website', images },
    twitter: { card: shareImage ? 'summary_large_image' : 'summary', title, description, images: shareImage ? [shareImage] : undefined },
    // The Space's logo as the tab icon, so the site never wears Frequency's favicon.
    ...(space.brandLogoUrl
      ? { icons: { icon: [{ url: space.brandLogoUrl }], apple: [{ url: space.brandLogoUrl }] } }
      : {}),
  }
}

export async function SitePage({
  slug,
  pageSlug: askedPage = HOME_SLUG,
  base,
  eventSlug: askedEvent,
  productId,
  journalSlug,
  joinTierId,
}: {
  slug: string
  pageSlug?: string
  /** An event drawn on the site itself (LIVE-3879, components/sites/site-event.tsx): `/events/<slug>`. */
  eventSlug?: string
  /** A product sold on the site itself (LIVE-3882, components/sites/site-product.tsx): `/shop/<product id>`. */
  productId?: string
  /** A journal piece read on the site itself (LIVE-3883, components/sites/site-journal.tsx): `/journal/<slug>`. */
  journalSlug?: string
  /** A membership joined on the site itself (LIVE-3880, components/sites/site-join.tsx): `/join/<tier id>`. */
  joinTierId?: string
  /** The path the site's links hang off: `/sites/<slug>` by default, `` on the Space's own domain or
   *  its free subdomain. */
  base?: string
}) {
  // FIRST, before any read: the site is cached and served to everyone, so it has no viewer.
  markAnonymousRender()
  // Public rendering only: raw cache, hosted resolution, editor and action reads remain canonical.
  const space = await projectLocalSiteSpace(await getSiteSpace(slug))
  if (!space) notFound()

  const website = publishedWebsiteSnapshot(space.preferences)
  // THE SPACE'S VISUAL BRAND (LIVE-699): its stored name, logo and accent, with the published website's own
  // over them, resolved once (lib/sites/site-brand.ts) for the header, the title and the share card.
  const websiteBrand = resolveSiteHeaderBrand(space, website)
  const brandName = websiteBrand.name
  // ONE PAGE PER TRIP (LIVE-4910): on a Travel site with the kit's trip page, `/events/<slug>` of one of the Space's upcoming trips
  // IS that trip page, about this trip (lib/sites/travel-trip-page.ts). Any other event keeps the plain event page below.
  const tripFocus = askedEvent && readSitePageStyle(space.preferences, TRAVEL_TRIP_PAGE).theme === 'travel' && website?.pages.some((p) => p.slug === TRAVEL_TRIP_PAGE)
    ? travelTripFocus({ theme: 'travel', pages: website.pages, eventSlug: askedEvent, upcoming: await getSpaceUpcomingEvents(space.id) })
    : null
  const pageSlug = tripFocus ? TRAVEL_TRIP_PAGE : askedPage
  const eventSlug = tripFocus ? undefined : askedEvent
  const savedWebsitePage = eventSlug || journalSlug || joinTierId || productId ? null : website?.pages.find((p) => p.slug === pageSlug) ?? null
  const shearCollective = isShearCollectiveSite(space.slug, website)
  const roster = shearCollective && (pageSlug === HOME_SLUG || pageSlug === 'rooms' || pageSlug === 'practitioners')
    ? practitioners(website?.pages.find(p => p.slug === 'practitioners')?.doc.content
      .find(b => b.type === 'RolePeople' && b.props.id === 'hc-practitioners-1')?.props.items) : []
  const refreshed = savedWebsitePage ? { ...savedWebsitePage, doc: await refreshAssetRefUrls(savedWebsitePage.doc, { websiteSpaceId: space.id }) } : null
  const { page: websitePage, config } = shearCollective && refreshed
    ? collectiveDisplay(refreshed, editorConfig, pageSlug === HOME_SLUG && roster.length
        ? <CollectiveAppointments home roster={roster} origin={appOrigin()} />
        : null)
    : { page: refreshed, config: editorConfig }
  // The site THEME picks the skin (Bold is the Menswork skin), the website FONT SET the faces (ADR-1726).
  // A PAGE may wear its own theme (LIVE-699, preferences.siteStyle.pages); every other page keeps the site's.
  const siteStyle = readSitePageStyle(space.preferences, pageSlug)
  // ONE source (ADR-1728): the theme is the site style, edited from Identity and branding or the editor's
  // Theme tab, so a published editor snapshot wears it too rather than the theme it was written in. The
  // theme, the font set and the accent resolve through lib/sites/site-render-style.ts, the same resolver the
  // website editor's canvas uses, so the preview is this page.
  const render = siteRenderStyle(siteStyle, websiteBrand.accent, defaultAccentForType(space.type))
  const boldSite = siteStyle.theme === 'bold'
  // The Wildheart theme (lib/theme/wildheart.ts): the third skin, light where Bold is dark. Its Space page
  // wears its font set like any theme; its own faces ride the website root (WILDHEART_FONT_CLASS).
  const wildSite = siteStyle.theme === 'wildheart'
  // The Network theme (lib/theme/network.ts): light and coastal, one bold color in four schemes. Its faces
  // ride the website root (NETWORK_FONT_CLASS); the scheme follows the owner's accent.
  const netSite = siteStyle.theme === 'network'
  // The Network Theme Kit (lib/theme/network-kit.ts, code id `network-kit`): paper, card tint and deep ink with one hero
  // color in four schemes. Its faces ride the website root (NETWORK_KIT_FONT_CLASS); the scheme follows the owner's accent.
  const networkKitSite = siteStyle.theme === 'network-kit'
  // The Temple theme (lib/theme/temple.ts): a lime-washed house, plaster and umber with one clay color and
  // arched shapes. Its faces ride the website root (TEMPLE_FONT_CLASS); the clay follows the owner's accent.
  const templeSite = siteStyle.theme === 'temple'
  // The Midnight theme (lib/theme/midnight.ts): a house after dark, true black and bone with one violet accent.
  const midnightSite = siteStyle.theme === 'midnight'
  // The Temple Theme Kit (lib/theme/temple-kit.ts): the same four faces as Temple, its own tokens, skin and blocks.
  const templeKitSite = siteStyle.theme === 'temple-kit'
  // The Designer theme (lib/theme/designer.ts): limewash and daylight, plaster grounds, charcoal type and one ochre accent.
  const designerSite = siteStyle.theme === 'designer'
  // The Free Human Theme Kit (lib/theme/free-human.ts): limewash, gilt and candle-dark with one madder accent.
  const freeHumanSite = siteStyle.theme === 'free-human'
  // New World (lib/theme/new-world.ts): the Frequency house look, Night or Day, Tide to start. Its faces ride the website root.
  const newWorldSite = siteStyle.theme === 'new-world'
  // Services (lib/theme/services.ts): the Vanta design system's night-first, glossy look with a Day register; Tide to start.
  const servicesSite = siteStyle.theme === 'services'
  // CyberWitch (lib/theme/cyberwitch.ts): iron and bone, one neon accent, dark only. Its faces ride the website root.
  const cyberwitchSite = siteStyle.theme === 'cyberwitch'
  // Mindless (lib/theme/mindless.ts): warm ink and bone, one paint accent, night first with a Day register. Its faces ride the website root.
  const mindlessSite = siteStyle.theme === 'mindless'
  // Aiden Tyack (lib/theme/aiden-tyack.ts): PRIVATE to aidentyack.com. Bone, pine and walnut, the hand stitch, Day first with a Night
  // register. Its faces ride the website root, and the root names the accent family so each register wears that family's own values.
  const aidenTyackSite = siteStyle.theme === 'aiden-tyack'
  // Craftsman (lib/theme/craftsman.ts): Aiden Tyack's public twin. The same sheet on its own root, the same faces and accent families.
  const craftsmanSite = siteStyle.theme === 'craftsman'
  // Jack Up the Vibe (lib/theme/jack-up-the-vibe.ts): PRIVATE to its Space. Warm paper, the fork emblem, measured lines, Day first with a
  // Night register; the root names the accent family the same way.
  const juvSite = siteStyle.theme === 'jack-up-the-vibe'
  // Travel (lib/theme/travel.ts): paper and sea, Day first with a Night register (data-time). Its chrome is the design export's own
  // header and footer (components/sites/travel-chrome.tsx), told per page whether the header lies over a photo.
  const travelSite = siteStyle.theme === 'travel'
  // Shear (lib/theme/shear.ts): PRIVATE to the Space `shear-karma`. Linen and film grain, sage, one clay ember and the forest band; Linen
  // first with an Evening register, and the root names the accent family the way Jack Up the Vibe does.
  const shearSite = siteStyle.theme === 'shear'
  // Boutique (lib/theme/boutique.ts): Shear's public twin, the same skin under its own root and tokens (--btq-*).
  const boutiqueSite = siteStyle.theme === 'boutique'
  // Co-Work (lib/theme/cowork.ts): the public duplicate of Meld. Cream paper, clay and sea, Day first with a Dusk register; the root
  // names the accent family (Clay, Sea or Sun) the way Shear does, and the faces are the ones Meld self-hosts.
  const coworkSite = siteStyle.theme === 'cowork'
  // Celestial (lib/theme/celestial.ts): the public twin of The Celestial Table. Parchment and gilt with the season's accent (the
  // owner's season or Gilt pick wins), Parchment first with a Night register; its faces ride its own sheet.
  const celestialSite = siteStyle.theme === 'celestial'
  // Alloy (lib/theme/alloy.ts): the forge at night, dark only. Its kit pages are drawn above (alloyPageOf); any other page the
  // owner builds wears the same forge in the metal the owner picked.
  const alloySite = siteStyle.theme === 'alloy'
  // The site THEME picks the skin (Bold is the Menswork skin), the website FONT SET the faces (ADR-1726).
  const theme = render.fonts
  // The Menswork page theme dresses the whole website (lib/theme/menswork.ts): its palette, shapes and the
  // current season's accent. Its teal stands in for the type's default accent; an accent the owner picked
  // still wins. Wildheart does the same with its violet.
  const skin = boldSite
    ? { theme: 'menswork' as const, season: mensworkSeason(new Date()) }
    : wildSite
      ? { theme: 'wildheart' as const, season: seasonOf(new Date()) }
      : netSite
        ? { theme: 'network' as const, season: mensworkSeason(new Date()), scheme: networkScheme(websiteBrand.accent) }
        : networkKitSite
          ? { theme: 'network-kit' as const, season: mensworkSeason(new Date()), scheme: networkKitScheme(websiteBrand.accent) }
        : templeSite
          ? { theme: 'temple' as const, season: mensworkSeason(new Date()) }
          : templeKitSite
            ? { theme: 'temple-kit' as const, season: mensworkSeason(new Date()) }
          : midnightSite
            ? { theme: 'midnight' as const, season: mensworkSeason(new Date()) }
            : designerSite
              ? { theme: 'designer' as const, season: mensworkSeason(new Date()) }
              : freeHumanSite
                ? { theme: 'free-human' as const, season: mensworkSeason(new Date()) }
                : newWorldSite
                  ? { theme: 'new-world' as const, season: mensworkSeason(new Date()), register: siteDials(siteStyle).register === 'day' ? ('day' as const) : ('night' as const), dials: siteRootDials(siteDials(siteStyle, themeEditor('new-world').own)) }
                  : cyberwitchSite
                    ? { theme: 'cyberwitch' as const, season: mensworkSeason(new Date()) }
                  : mindlessSite
                    ? { theme: 'mindless' as const, season: mensworkSeason(new Date()), register: siteDials(siteStyle, themeEditor('mindless').own).register === 'day' ? ('day' as const) : ('night' as const), dials: siteRootDials(siteDials(siteStyle, themeEditor('mindless').own)) }
                  : aidenTyackSite
                    ? { theme: 'aiden-tyack' as const, season: mensworkSeason(new Date()), register: siteDials(siteStyle, themeEditor('aiden-tyack').own).register === 'night' ? ('night' as const) : ('day' as const), family: aidenTyackScheme(websiteBrand.accent), dials: siteRootDials(siteDials(siteStyle, themeEditor('aiden-tyack').own)) }
                  : craftsmanSite
                    ? { theme: 'craftsman' as const, season: mensworkSeason(new Date()), register: siteDials(siteStyle, themeEditor('craftsman').own).register === 'night' ? ('night' as const) : ('day' as const), family: craftsmanScheme(websiteBrand.accent), dials: siteRootDials(siteDials(siteStyle, themeEditor('craftsman').own)) }
                  : juvSite
                    ? { theme: 'jack-up-the-vibe' as const, season: mensworkSeason(new Date()), register: siteDials(siteStyle, themeEditor('jack-up-the-vibe').own).register === 'night' ? ('night' as const) : ('day' as const), family: juvScheme(websiteBrand.accent), dials: siteRootDials(siteDials(siteStyle, themeEditor('jack-up-the-vibe').own)) }
                  : shearSite
                    ? { theme: 'shear' as const, season: mensworkSeason(new Date()), register: siteDials(siteStyle, themeEditor('shear').own).register === 'night' ? ('night' as const) : ('day' as const), family: shearScheme(websiteBrand.accent) }
                  : boutiqueSite
                    ? { theme: 'boutique' as const, season: mensworkSeason(new Date()), register: siteDials(siteStyle, themeEditor('boutique').own).register === 'night' ? ('night' as const) : ('day' as const), family: boutiqueScheme(websiteBrand.accent) }
                  : coworkSite
                    ? { theme: 'cowork' as const, season: mensworkSeason(new Date()), register: siteDials(siteStyle, themeEditor('cowork').own).register === 'night' ? ('night' as const) : ('day' as const), family: coworkScheme(websiteBrand.accent) }
                  : celestialSite
                    ? { theme: 'celestial' as const, season: mensworkSeason(new Date()), celestial: { season: celestialSiteSeason(websiteBrand.accent, new Date()), register: siteDials(siteStyle, themeEditor('celestial').own).register === 'night' ? ('night' as const) : ('day' as const) } }
                  : alloySite
                    ? { theme: 'alloy' as const, season: mensworkSeason(new Date()), alloy: { metal: alloyMetal(siteStyle.dials?.accent) } }
                  : travelSite
                    ? { theme: 'travel' as const, season: mensworkSeason(new Date()), register: siteDials(siteStyle, themeEditor('travel').own).register === 'night' ? ('night' as const) : ('day' as const), travel: travelChromeOf(websitePage?.doc) }
                  : servicesSite
                    ? { theme: 'services' as const, season: mensworkSeason(new Date()), register: siteDials(siteStyle).register === 'day' ? ('day' as const) : ('night' as const), dials: servicesDials(siteDials(siteStyle, themeEditor('services').own)) }
                    : null
  const siteFontClass = wildSite ? WILDHEART_FONT_CLASS : netSite ? NETWORK_FONT_CLASS : networkKitSite ? NETWORK_KIT_FONT_CLASS : templeSite || templeKitSite ? TEMPLE_FONT_CLASS : midnightSite ? MIDNIGHT_FONT_CLASS : designerSite ? DESIGNER_FONT_CLASS : freeHumanSite ? FREE_HUMAN_FONT_CLASS : newWorldSite ? NEW_WORLD_FONT_CLASS : servicesSite ? SERVICES_FONT_CLASS : cyberwitchSite ? CYBERWITCH_FONT_CLASS : mindlessSite ? MINDLESS_FONT_CLASS : aidenTyackSite || craftsmanSite ? AIDEN_TYACK_FONT_CLASS : juvSite ? JUV_FONT_CLASS : shearSite ? SHEAR_FONT_CLASS : boutiqueSite ? BOUTIQUE_FONT_CLASS : coworkSite ? MELD_FONT_CLASS : travelSite ? TRAVEL_FONT_CLASS : alloySite ? ALLOY_FONT_CLASS : undefined
  // The owner's global styles over the theme the site actually wears (ADR-1728).
  const lookOverrides = siteLookOverrides(render.lookStyle)
  const fullFooter = siteLook(render.lookStyle).footer === 'full'
  const accentVars = render.accentVars
  const editorTheme = render.editorTheme
  // The Coming soon notice's one way on: a clearly labelled Frequency link, absolute (on the Space's own
  // host a `/spaces/...` path is not a site page).
  const profileHref = `${appOrigin()}/spaces/${space.slug}`
  const siteBase = base ?? `/sites/${space.slug}`

  if (!readWebsitePublished(space.preferences)) {
    // A deep link into an unpublished site has nothing to show yet; only the root gets the notice.
    if (pageSlug !== HOME_SLUG) notFound()
    return (
      <AccentScope vars={accentVars} theme={theme}>
        {skin ? (
          <div data-house-theme={skin.theme} data-th={skin.theme === 'new-world' || skin.theme === 'services' || skin.theme === 'mindless' ? skin.register ?? 'night' : skin.theme === 'aiden-tyack' || skin.theme === 'craftsman' || skin.theme === 'jack-up-the-vibe' || skin.theme === 'shear' || skin.theme === 'cowork' || skin.theme === 'boutique' ? skin.register ?? 'day' : undefined} data-type={skin.dials?.type} data-motion={skin.dials?.motion} data-image={skin.dials?.image} data-season={skin.theme === 'celestial' ? skin.celestial?.season ?? undefined : skin.season} data-theme={skin.theme === 'celestial' ? (skin.celestial?.register === 'night' ? 'night' : 'parchment') : undefined} data-ca-metal={skin.alloy && skin.alloy.metal !== 'gold' ? skin.alloy.metal : undefined} data-time={skin.theme === 'travel' ? skin.register : undefined} data-scheme={skin.theme === 'aiden-tyack' || skin.theme === 'craftsman' || skin.theme === 'jack-up-the-vibe' || skin.theme === 'shear' || skin.theme === 'cowork' || skin.theme === 'boutique' ? skin.family : skin.scheme} className={siteFontClass}>
            <style>{wildSite ? WILDHEART_CSS : netSite ? NETWORK_CSS : networkKitSite ? NETWORK_KIT_CSS : templeSite ? TEMPLE_CSS : templeKitSite ? TEMPLE_KIT_CSS : midnightSite ? MIDNIGHT_CSS : designerSite ? DESIGNER_CSS : freeHumanSite ? FREE_HUMAN_CSS : newWorldSite ? NEW_WORLD_CSS + NEW_WORLD_DIALS_CSS : cyberwitchSite ? CYBERWITCH_CSS : mindlessSite ? MINDLESS_CSS : aidenTyackSite ? AIDEN_TYACK_CSS : craftsmanSite ? CRAFTSMAN_CSS : juvSite ? JUV_CSS : shearSite ? SHEAR_CSS : boutiqueSite ? BOUTIQUE_CSS : coworkSite ? COWORK_CSS : celestialSite ? CELESTIAL_CSS : alloySite ? ALLOY_CSS : travelSite ? TRAVEL_CSS : servicesSite ? SERVICES_SITE_CSS : MENSWORK_CSS}</style>
            <SiteComingSoon brandName={brandName} profileHref={profileHref} />
          </div>
        ) : (
          <SiteComingSoon brandName={brandName} profileHref={profileHref} />
        )}
      </AccentScope>
    )
  }

  // Only the published Collective site replaces the previous guest-facing destinations.
  // Existing guests still manage and confirm bookings through the separate token routes.
  if (shearCollective) {
    const destination = shearCollectiveDestination(pageSlug, productId ?? joinTierId ?? journalSlug)
    if (destination) {
      if (destination === 'gone' || !website?.pages.some((page) => page.slug === destination)) notFound()
      redirect(siteHref(siteBase, destination))
    }
  }

  // The private Daniel Tyack kit (LIVE-3162): its seven pages are a self-styled kit with live events and working
  // forms; any other address falls through to the normal render below.
  const danielPage = danielTyackPageOf(siteStyle.theme, space.slug, pageSlug)
  if (danielPage) return <DanielTyackPublicPage spaceId={space.id} slug={space.slug} page={danielPage} siteBase={siteBase} preferences={space.preferences} />

  // The private Conscious Copper Armory kit (LIVE-3171): its pages draw from the live shop, events and contact door. A
  // feature page whose feature is off answers null, and the normal render below takes the address.
  // The private Meld kit (LIVE-3383): the export's own six pages, with live events and Circles. Contact goes to the site's
  // Contact page while it serves one, otherwise to the Space.
  const meldPage = meldPageOf(siteStyle.theme, space.slug, pageSlug)
  if (meldPage) {
    const contactHref = siteServesContactPage(space.preferences) ? siteHref(siteBase, SITE_CONTACT_SLUG) : `${appOrigin()}/spaces/${space.slug}`
    return <MeldPublicPage space={space} page={meldPage} siteBase={siteBase} contactHref={contactHref} />
  }

  // The private Hearts on Fire kit (owner 2026-12-10): the export's own six screens, with the live Circles and next night.
  const hofPage = hofPageOf(siteStyle.theme, space.slug, pageSlug)
  if (hofPage) {
    const contactHref = siteServesContactPage(space.preferences) ? siteHref(siteBase, SITE_CONTACT_SLUG) : `${appOrigin()}/spaces/${space.slug}`
    return <HofPublicPage space={space} page={hofPage} siteBase={siteBase} contactHref={contactHref} />
  }
  // Its Contact page wears the kit's frame and the live form (LIVE-3505): the export has no contact screen of its own.
  if (pageSlug === SITE_CONTACT_SLUG && siteServesContactPage(space.preferences) && hofPageOf(siteStyle.theme, space.slug, 'home')) {
    const basics = await siteChromeBasics(space, siteBase)
    const inquiry = buildHouseContact({ space, grid: profileGrid(space.preferences), links: basics.siteLinks, cta: basics.cta }).blocks[0]
    if (inquiry?.kind === 'inquiry') return <HofContactPage space={space} siteBase={siteBase} words={{ eyebrow: inquiry.eyebrow, title: inquiry.title, body: inquiry.body, form: inquiry.form }} />
  }

  // The private Celestial Table kit (owner 2026-12-10): the export's home and feast pages, with today's sky and the next
  // live feast.
  const ctPage = ctPageOf(siteStyle.theme, space.slug, pageSlug)
  if (ctPage) {
    const contactHref = siteServesContactPage(space.preferences) ? siteHref(siteBase, SITE_CONTACT_SLUG) : `${appOrigin()}/spaces/${space.slug}`
    return <CelestialTablePublicPage space={space} page={ctPage} siteBase={siteBase} contactHref={contactHref} />
  }

  // The public Celestial theme (LIVE-4348, owner 2026-12-17 "Design pages + matched blocks"): the design's home and next-feast
  // pages with neutral words and the Space's name; every other page is the editable block kit.
  const celPage = celestialPageOf(siteStyle.theme, pageSlug)
  if (celPage) {
    const contactHref = siteServesContactPage(space.preferences) ? siteHref(siteBase, SITE_CONTACT_SLUG) : `${appOrigin()}/spaces/${space.slug}`
    const night = siteDials(siteStyle, themeEditor('celestial').own).register === 'night'
    return <CelestialPublicPage space={space} brand={brandName} page={celPage} siteBase={siteBase} contactHref={contactHref} season={celestialSiteSeason(websiteBrand.accent, new Date())} night={night} />
  }

  const copperPage = copperArmoryPageOf(siteStyle.theme, space.slug, pageSlug)
  if (copperPage) {
    const copperCta = (await siteChromeBasics(space, siteBase)).cta
    const copper = await CopperArmoryPublicPage({ space, page: copperPage, siteBase, siteStyle, cta: copperCta })
    if (copper) return copper
  }

  // The public Alloy kit: the forge's pages under the Space's own name, from its live shop, events, FAQ and reviews. A
  // feature page whose feature is off answers null, and the normal render below takes the address.
  const alloyPage = alloyPageOf(siteStyle.theme, space.slug, pageSlug)
  if (alloyPage) {
    const alloyCta = (await siteChromeBasics(space, siteBase)).cta
    const alloy = await AlloyPublicPage({ space, page: alloyPage, siteBase, siteStyle, cta: alloyCta })
    if (alloy) return alloy
  }

  const { origin, hasContact, contactInMenu, booking, give, pages, homeHref, siteLinks, cta, pageLinks, tagline } = await siteChromeBasics(space, siteBase)
  const websiteChrome = resolveWebsiteChrome(website, { name: brandName, tagline, cta })
  // The reader's own membership in THIS Space, asked for after the cached page is up (LIVE-699).
  const memberBadge = <SiteMemberBadge endpoint={`${origin}/api/sites/${space.slug}/membership`} href={templeSite ? siteHref(siteBase, SITE_ACCOUNT_SLUG) : `${origin}/spaces/${space.slug}/memberships`} pill={wildSite || templeSite} label={templeSite ? 'Your house' : undefined} showName={templeSite} />
  const chromeCta = resolveWebsiteChromeCta(website?.chrome, cta, siteBase, siteLinks)
  // The "Check in with Frequency" door (LIVE-944): only while Regulars is on at this Space. It points at the
  // Space's page in the app, where the member reads the card and the door code does the check-in.
  const regulars = loyaltyEnabled() ? await getLoyaltyProgram(space.id) : null
  const checkIn = regulars?.status === 'on' ? { href: `${origin}/spaces/${space.slug}`, line: nearbyLine(regulars) } : null
  const contactPage = pageSlug === SITE_CONTACT_SLUG && hasContact
  const bookPage = pageSlug === SITE_BOOK_SLUG && booking.takesBookings
  const accountPage = pageSlug === SITE_ACCOUNT_SLUG && templeSite
  const eventPage = !!eventSlug
  const journalPage = !!journalSlug
  const joinPage = !!joinTierId
  const productPage = !!productId
  const givePage = pageSlug === SITE_GIVE_SLUG && !!give && !websitePage
  if (!givePage && !journalPage && !eventPage && !joinPage && !productPage && !contactPage && !bookPage && !accountPage && !websitePage && !hasPage(space.preferences, pageSlug)) notFound()

  // Stamp the tenant so any block that resolves its rows from the active Space reads THIS one, the same
  // line the public page carries.
  setActiveSpace(space)
  const home = pageSlug === HOME_SLUG

  // Home is the house theme (components/sites/house-home.tsx) over the operator's own Home blocks; a
  // custom page renders its own page doc the way the profile renders it, inside the same chrome.
  // LIVE-903: a Wildheart site's Home is its own page doc, composed from registered blocks and drawn by the
  // same sections as every other page (the handoff's Home is a composition, not the house Home's rows).
  // Without a Home doc the site keeps the house Home over the profile rows, like any theme.
  const wildHome = home && wildSite && !websitePage && readPageDoc(space.preferences, HOME_SLUG) !== null
  // Network does the same (LIVE-906): The Group's Home is a composition of the Network section blocks.
  const netHome = home && netSite && !websitePage && readPageDoc(space.preferences, HOME_SLUG) !== null
  const model = home && !websitePage && !wildHome && !netHome
    ? await buildHouseHome({
        space,
        grid: profileGrid(space.preferences),
        brandName,
        tagline,
        origin,
        links: siteLinks,
        cta,
        // A block the theme does not style keeps the Space page's own render (same component, same grid).
        renderRow: (row) => <SpaceProfileModules space={toProfileContext(space)} grid={row} />,
      })
    : null
  // A Network website's Contact page is its Contact form block, lifted from its Home page (networkContactDoc).
  const netContactDoc = contactPage && netSite ? networkContactDoc(website?.pages.find((pg) => pg.slug === HOME_SLUG)?.doc ?? readPageDoc(space.preferences, HOME_SLUG), readProfileData(space.preferences)) : null
  const contactModel = netSite ? null : contactPage ? buildHouseContact({ space, grid: profileGrid(space.preferences), links: siteLinks, cta }) : null
  // A Menswork site's menu is its pages, the same on every page (the design system's site nav); the house
  // look's Home section anchors stay on Home.
  // A Business Space's SAVED menu (shared with its Space page) wins; otherwise the site's own menu.
  const menu =
    siteMenuLinks(space, { homeHref, pages, hasContact: contactInMenu, booking, origin }, siteBase, model?.nav ?? []) ??
    (skin && pageLinks.length > 0 ? mensworkSiteMenu(homeHref, pages, pageLinks) : [...(model?.nav ?? []), ...pageLinks])
  // The Temple Kit header marks the page being read (its clay underline); other skins draw their menu as it was.
  const admin = netSite ? siteAdminLinks(origin, space.slug, siteBase, null, 'network') : boldSite ? siteAdminLinks(origin, space.slug, siteBase, null) : siteAdminLinks(origin, space.slug, siteBase, null, 'builder')
  if (shearCollective) admin.menu.push({ label: 'Room reservations', href: origin + '/spaces/shearkarma/rooms' })
  if (shearCollective) admin.menu.push({ label: 'Systems map', href: siteBase === '' ? '/admin/overview' : origin + siteAdminHandoffPath(space.slug, 'overview') })
  const here = siteHref(siteBase, pageSlug)
  const links = templeKitSite || travelSite ? menu.map((l) => (l.href === here ? { ...l, current: true } : l)) : menu
  const headerLogo = siteLogo(space, website ? websiteBrand.logo : space.brandLogoUrl)

  // A custom page draws its blocks as the site page sections (components/sites/menswork-page.tsx), with the
  // Space's own events, circles and journeys, in EITHER theme: the theme is only the stylesheet (Bold:
  // MENSWORK_PAGE_CSS, Frequency: FREQUENCY_PAGE_CSS), so a switch re-dresses every block (ADR-1727). On
  // Bold the season bar names the module now and the next Circle Night.
  // LIVE-869: a site's `calendar` page (listed among its pages, so the owner places it in the menu) is the
  // public yearly calendar, not a page doc.
  const calendarPage = pageSlug === SITE_CALENDAR_SLUG
  const customPage = (!home || wildHome || netHome) && !contactPage && !bookPage && !accountPage && !calendarPage
  const mwBlocks: MwBlock[] | null =
    customPage
      ? ((withVisibleBlocks(await loadSpacePageDoc(space.preferences, brandName, pageSlug)).content ?? []) as MwBlock[])
          .filter((b) => b && typeof b.type === 'string' && b.type !== 'SpaceIdentityHeader')
          .map((b) => ({ type: b.type, props: (b.props ?? {}) as Record<string, unknown> }))
      : null
  const mwPlan = mwBlocks ? planMensworkPage(mwBlocks) : null
  // The live rows, the bound domain, the editor content and its feature data are independent reads, so
  // they run together: a cache miss after every owner save pays for the slowest one, not the sum.
  const recordingIds = websitePage ? docRecordingIds(websitePage.doc) : []
  const [mwLive, boundDomain, websiteContent, websiteFeatures, newWorldLive, siteJournal, siteRecordings] = await Promise.all([
    skin || websitePage || mwPlan
      ? loadMensworkLive(space.id, {
          events: true,
          circles: !!websitePage || !!mwPlan?.some((p) => p.kind === 'circles'),
          journeys: !!websitePage || !!mwPlan?.some((p) => p.kind === 'journeys'),
        })
      : null,
    boundSiteDomain(space),
    websitePage
      ? getSpaceContentData(space.id, { name: brandName, type: space.type, logoUrl: websiteBrand.logo, coverUrl: space.coverImageUrl, tagline: space.tagline, slug: space.slug, profile: readProfileData(space.preferences) }).then(async (content) => {
          // The Temple's week and event cards expand the Space's recurring series themselves, so the page gets the series rows too.
          const drawsSeries = (websitePage.doc.content ?? []).some((b) => typeof b?.type === 'string' && (b.type.startsWith('Temple') || b.type.startsWith('FreeHuman')))
          const withSeries = drawsSeries && content ? { ...content, series: await getSpaceSeriesRows(space.id) } : content
          // The Travel blocks read the trips' rooms, the deposit, gift amounts, plans, the shop and field notes off the travel bag
          // (LIVE-3234); read only when the page draws one, from the events this bag already holds.
          return withSeries && docHasTravelBlocks(websitePage.doc) ? { ...withSeries, travel: await loadTravelLive(space.id, space.slug, withSeries.events, tripFocus) } : withSeries
        })
      : null,
    websitePage ? loadWebsiteFeatures(space.id, [websitePage.doc]) : {},
    // The New World plans, shop and posts blocks read the Space's memberships, shop and library (LIVE-2053); read only when the page draws one.
    // The role Membership block (LIVE-3880) and the role Shop and Booking blocks (LIVE-3882) read the same bag.
    websitePage ? (docHasLivePlanRoles(websitePage.doc) || docHasLiveShopRoles(websitePage.doc) || docHasNewWorldBlocks(websitePage.doc) ? loadNewWorldLive(space.id, space.slug, docHasNewWorldWall(websitePage.doc)) : null) : null,
    // The Library role block draws the Space's own posts, Journeys and Practices (LIVE-3883); read only when the page draws one.
    websitePage && docHasLibraryRole(websitePage.doc) ? loadSiteJournal(space.id) : null,
    // The Recording role block plays the Airwaves recordings it picked (LIVE-4933), resolved here as a stranger; read only when the page draws one.
    recordingIds.length ? loadSiteRecordings(recordingIds) : null,
  ])
  const withNewWorld = websiteContent ? (newWorldLive ? { ...websiteContent, newWorld: newWorldLive } : websiteContent) : undefined
  const withJournal = withNewWorld && siteJournal ? { ...withNewWorld, journal: { rows: siteJournalRows(siteJournal) } } : withNewWorld
  const websiteSpace = withJournal && siteRecordings ? { ...withJournal, recordings: siteRecordings } : withJournal
  // Bold's season bar names the module now and the next Circle Night; Wildheart's date line names the sky
  // and the Space's next event, whatever it is called.
  const seasonNow = boldSite
    ? {
        ...mensworkNowLine((space.preferences as Record<string, unknown> | null)?.pageDocs, new Date()),
        next: mwLive?.events.find((e) => /circle night/i.test(e.title)) ?? null,
      }
    : networkKitSite
      ? (() => {
          // The kit's announce bar names the Space's next gathering, whatever it is called.
          const next = mwLive?.events[0] ?? null
          return { module: next?.title ?? '', theme: null, next }
        })()
    : freeHumanSite
      ? (() => {
          // The kit's announce bar names the Space's next gathering, whatever it is called.
          const next = mwLive?.events[0] ?? null
          return { module: next?.title ?? '', theme: null, next }
        })()
    : midnightSite
      ? (() => {
          // Midnight's top bar names the moon and the Space's next gathering, whatever it is called.
          const next = mwLive?.events[0] ?? null
          return { module: next?.title ?? '', theme: null, next }
        })()
    : wildSite
      ? (() => {
          // The next Circle Night when the Space has one coming (the handoff's "Next Circle Night" line), else
          // whatever comes next.
          const next = mwLive?.events.find((e) => /circle night/i.test(e.title)) ?? mwLive?.events[0] ?? null
          return { module: next?.title ?? '', theme: null, next }
        })()
      : null
  // The site's own entity, on its own origin: the root layout only carries Frequency's Organization.
  const entity = siteEntitySchema({
    type: space.type,
    name: brandName,
    url: siteBaseUrl(space.slug, boundDomain, origin),
    description: siteDescription(space, brandName, HOME_SLUG) ?? null,
    images: [space.coverImageUrl, space.brandLogoUrl],
  })

  // The Network website's header tools: a search over the site's own pages, chapters, circles and events, and
  // the account cluster (Log in, Sign up, Cart, Profile). Pages stay on the site; a chapter, circle or event
  // opens where it is hosted on Frequency (owner ask 2026-12-15), since an in-page anchor only worked on Home.
  const home0 = homeHref === '/' ? '' : homeHref
  const searchItems: SearchItem[] = netSite
    ? [
        ...pages.filter((pg) => pg.slug !== HOME_SLUG).map((pg) => ({ label: pg.label, kicker: 'Page', href: siteHref(siteBase, pg.slug) })),
        ...(hasContact ? [{ label: 'Contact', kicker: 'Page', href: siteHref(siteBase, SITE_CONTACT_SLUG) }] : []),
        ...(websiteContent?.chapters ?? []).map((c) => ({ label: c.name, kicker: 'Chapter', href: `${origin}/spaces/${encodeURIComponent(c.slug)}` })),
        ...(mwLive?.circles ?? []).map((c) => ({ label: c.name, kicker: 'Circle', href: `${origin}/circles/${encodeURIComponent(c.slug)}` })),
        ...(mwLive?.events ?? []).slice(0, 30).map((e) => ({ label: e.title, kicker: `Event · ${e.startsAt.slice(0, 10)}`, href: `${origin}/events/${encodeURIComponent(e.slug)}` })),
      ]
    : []
  const networkTools = netSite ? (
    <>
      <NetworkSearch items={searchItems} />
      <NetworkAccount origin={origin} slug={space.slug} cartHref={`${home0}/#merch`} />
    </>
  ) : null

  // Theme-named block families on a site that does not wear that theme (the contract skin sheet below).
  const foreignFamilies = [...skinFamiliesIn(websitePage?.doc ?? mwBlocks)].filter((family) => isForeignFamily(family, siteStyle.theme))

  return (
    // The Space's PAGE THEME rides the same wrapper as the accent (ADR-578), so the site wears the
    // owner's accent and faces rather than the default Frequency look.
    <AccentScope vars={accentVars} theme={theme}>
      {isLocalSiteProjection(space) && <div role="status" className="border-b border-border bg-surface-elevated px-4 py-2 text-center text-body-sm text-text">Local draft preview. These changes have not been published.</div>}
      <JsonLd data={entity} />
      {/* A Bold or Wildheart site wears the editor's tokens; a Frequency site keeps the house tokens its sheets read. */}
      <div data-website-theme={website && skin ? editorTheme : undefined} style={website && skin ? websiteThemeVars(editorTheme, websiteBrand.accent) : undefined} className={shearCollective && websitePage ? [siteFontClass, collectiveStyle.collective].filter(Boolean).join(' ') : siteFontClass} data-collective-page={shearCollective ? websitePage?.slug : undefined}>
      {website && skin && <style>{WEBSITE_TOKEN_CSS}</style>}
      {websitePage && !skin && <style>{FREQUENCY_PAGE_CSS}</style>}
      {/* Network sections on a site that does not wear Network bring their own sheet, in the site's palette. */}
      {!netSite && docHasNetworkBlocks(websitePage?.doc ?? mwBlocks) && <style>{NETWORK_BLOCK_CSS}</style>}
      {/* A theme-named family on a site that does not wear that theme brings its own rules, in the site's palette (LIVE-1853). */}
      {foreignFamilies.length > 0 && <style>{contractSkinCss(foreignFamilies)}</style>}
      <SiteChrome
        brandName={websiteChrome.name}
        homeHref={homeHref}
        links={shearCollective ? pages.map((page) => ({ label: page.label, href: siteHref(siteBase, page.slug), current: page.slug === pageSlug })) : links}
        cta={netSite ? null : chromeCta}
        themeFonts={!!website || hasChosenTheme(space.preferences)}
        skin={skin}
        themeStylesheet={siteThemeStylesheet(skin?.theme, lookOverrides)}
        logoUrl={skin ? (website ? websiteBrand.logo : space.brandLogoUrl) : headerLogo.logoUrl}
        logoMode={headerLogo.logoMode}
        tagline={website ? websiteChrome.tagline : fullFooter ? tagline : null}
        showBrandFooter={shearCollective || fullFooter}
        look={lookOverrides}
        member={memberBadge}
        tools={netSite ? networkTools : null}
        footer={skin ? siteFooterFor(readSiteFooter(space.preferences), siteLinks, origin) : null}
        checkIn={checkIn}
        spaceSlug={space.slug}
        credit={effectiveFooterBadge(readFooterBadge(space.preferences), badgeRemovalHeld(space.plan, space.entitlements))}
        seasonNow={seasonNow ? { module: seasonNow.module, theme: seasonNow.theme, next: seasonNow.next?.startsAt ?? null } : null}
        admin={admin}
      >
        {productPage && productId ? (
          <SiteProduct
            workshopInquiry={PRIVATE_THEME_SITES['aiden-tyack']?.includes(space.slug) && (await workshopPayments(space)) !== 'ready'}
            spaceId={space.id}
            spaceSlug={space.slug}
            productId={productId}
            brandName={brandName}
            shopHref={pages.some((p) => p.slug === 'shop') ? siteHref(siteBase, 'shop') : null}
          />
        ) : journalPage && journalSlug ? (
          <SiteJournal
            spaceId={space.id}
            spaceSlug={space.slug}
            slug={journalSlug}
            origin={origin}
            siteBase={siteBase}
            backHref={pages.some((p) => p.slug === SITE_JOURNAL_PATH) ? siteHref(siteBase, SITE_JOURNAL_PATH) : homeHref}
          />
        ) : givePage ? (
          <SiteGive spaceId={space.id} spaceSlug={space.slug} brandName={brandName} />
        ) : joinPage && joinTierId ? (
          <SiteJoin spaceId={space.id} spaceSlug={space.slug} tierId={joinTierId} brandName={brandName} />
        ) : eventPage && eventSlug ? (
          <SiteEvent
            spaceSlug={space.slug}
            eventSlug={eventSlug}
            origin={origin}
            siteBase={siteBase}
            gatheringsHref={pages.some((p) => p.slug === 'gatherings') ? siteHref(siteBase, 'gatherings') : null}
            askHref={siteLinks.contactHref ?? siteLinks.formHref ?? (siteLinks.email ? `mailto:${siteLinks.email}` : null)}
          />
        ) : shearCollective && websitePage?.slug === 'map' ? (
          <ShearCollectiveMap siteBase={siteBase} />
        ) : website && websitePage && mwLive ? (
          <>
            {shearCollective && websitePage.slug === 'rooms' && <CollectiveAppointments roster={roster} origin={origin}><RoomPanel origin={origin} /></CollectiveAppointments>}
            {shearCollective && websitePage.slug === 'practitioners' && <CollectiveAppointments roster={roster} origin={origin} />}
            <WebsiteDocument doc={websitePage.doc} theme={editorTheme} config={config} metadata={{ space: websiteSpace, websiteFeatures }} live={mwLive} links={siteLinks} origin={origin} title={websitePage.label} />
          </>
        ) : model ? (
          <>
            <HouseHome model={model} />
            {/* LIVE-869, LIVE-872: a Menswork Home ends with the Space's Frequency calendar, a section with no
                menu anchor. */}
            {boldSite && (
              <section className={`${SITE_CONTAINER} pb-16 sm:pb-24`}>
                <SitePublicCalendar space={space} brandName={brandName} />
              </section>
            )}
          </>
        ) : calendarPage ? (
          <div className={`${SITE_CONTAINER} pb-16 pt-28 sm:pb-24`}>
            <h1 className="hs-h2">{pages.find((p) => p.slug === pageSlug)?.label ?? 'Calendar'}</h1>
            <div className="mt-10">
              <SitePublicCalendar space={space} brandName={brandName} />
            </div>
          </div>
        ) : netContactDoc && mwLive ? (
          <WebsiteDocument doc={netContactDoc} theme={editorTheme} config={config} metadata={{ space: websiteContent ?? undefined, contactPage: true }} live={mwLive} links={siteLinks} origin={origin} title="Contact" />
        ) : contactModel ? (
          <>
            {/* The form hero carries the page's h1 when the Contact form block has a heading. */}
            {!contactModel.blocks.some((b) => b.kind === 'inquiry' && b.hero && b.title) && <h1 className="sr-only">Contact {brandName}</h1>}
            {contactModel.blocks.map((b, i) => (
              <HouseBlock key={b.key} block={b} first={i === 0} />
            ))}
          </>
        ) : accountPage ? (
          <div className={`${SITE_CONTAINER} pb-16 pt-28 sm:pb-24`}>
          <SiteAccount
            membershipEndpoint={`${origin}/api/sites/${space.slug}/membership`}
            rsvpsEndpoint={`${origin}/api/sites/${space.slug}/rsvps`}
            signInHref={`${origin}/sign-in`}
            plansHref={`${origin}/spaces/${space.slug}/memberships`}
            eventsHref={`${origin}/events`}
            brandName={brandName}
          />
          </div>
        ) : bookPage && booking ? (
          <div className={`${SITE_CONTAINER} pb-16 pt-28 sm:pb-24`} data-site-book>
            {/* LIVE-3917: the Book page opens like the site's other pages: an eyebrow, the title with its accent, a lead. */}
            <header className="max-w-2xl" data-site-book-head>
              <p className="hs-eyebrow">Book a visit</p>
              <h1 className="hs-h2">Book a time <em>with {brandName}.</em></h1>
              <p className="hs-lead mt-4">Pick a service to see its open times. Times show in your own time zone.</p>
            </header>
            <div className="mt-12">
              <SiteBooking
                spaceId={space.id}
                slug={space.slug}
                services={booking.services}
                timezone={booking.timezone}
                origin={origin}
                depositsLive={booking.services.some((s) => s.productId) && (await bookingDepositsLive(space.id))}
                policy={readBookingPolicy(space.preferences)}
              />
            </div>
          </div>
        ) : mwBlocks && mwPlan && mwLive ? (
          <>
          {!skin && <style>{FREQUENCY_PAGE_CSS}</style>}
          <MensworkPage
            blocks={mwBlocks}
            plan={mwPlan}
            live={mwLive}
            links={siteLinks}
            origin={origin}
            pageTitle={pages.find((p) => p.slug === pageSlug)?.label ?? brandName}
            renderOther={(b) => (
              <Suspense fallback={<ProfileBodySkeleton />}>
                <SpaceLanding slug={space.slug} pageSlug={pageSlug} anonymous site siteLinks={siteLinks} onlyIndexes={[mwBlocks.indexOf(b)]} />
              </Suspense>
            )}
          />
          </>
        ) : (
          <div className={`${SITE_CONTAINER} pb-16 pt-28 sm:pb-24`}>
            <h1 className="hs-h2">{pages.find((p) => p.slug === pageSlug)?.label ?? brandName}</h1>
            <div className="mt-10">
              <Suspense fallback={<ProfileBodySkeleton />}>
                <SpaceLanding slug={space.slug} pageSlug={pageSlug} anonymous site siteLinks={siteLinks} />
              </Suspense>
            </div>
          </div>
        )}
      </SiteChrome>
      </div>
    </AccentScope>
  )
}

/** A site page's meta description:')}(?:/([^/?#]+))?`).exec(href)
    if (local && (!seg || !seg[1] || links.pages.includes(seg[1]) || seg[1] === 'contact' || seg[1] === 'book')) return local.href
    return href.startsWith('/') ? `${origin}${href}` : href
  }
  return { ...footer, columns: footer.columns.map((c) => ({ ...c, links: c.links.map((l) => ({ ...l, href: resolve(l.href) })) })) }
}

/** The Contact page of a Network website, from the Contact form block on its Home page (a Contact block, else the
 *  Coffee card's contact half), so editing that block edits this page. A Home with neither falls back to the
 *  Space's own email and phone. */
function networkContactDoc(home: { content?: { type?: string; props?: Record<string, unknown> }[] } | null, profile: { email?: string | null; phone?: string | null }) {
  const blocks = home?.content ?? []
  const own = blocks.find((b) => b.type === 'NetworkContact')
  const coffee = blocks.find((b) => b.type === 'NetworkCoffee')
  const c = coffee?.props ?? {}
  const keep = ['email', 'phone', 'links', 'image', 'alt', 'focus', 'formShowPhone', 'formMessageLabel', 'formSubmitLabel', 'formSuccess', 'formOptIn']
  const props = own?.props ?? {
    ...Object.fromEntries(keep.filter((k) => c[k] !== undefined).map((k) => [k, c[k]])),
    eyebrow: 'Contact', title: typeof c.reachTitle === 'string' && c.reachTitle.trim() ? c.reachTitle : 'Get in *touch.*',
    lead: typeof c.reachBody === 'string' && c.reachBody.trim() ? c.reachBody : "Drop us a message and we'll reach out in a jiffy.",
    ...(coffee ? {} : { email: profile.email ?? '', phone: profile.phone ?? '' }),
  }
  return { root: { props: {} }, content: [{ type: 'NetworkContact', props: { ...props, id: 'contact-page' } }] }
}

/** A site page's meta description: the website intro (the line the hero leads with), else the Space
 *  tagline. The Contact and Book pages say what they are for, so they never repeat Home's. */
function siteDescription(space: Space, brandName: string, pageSlug: string): string | undefined {
  const intro = readSiteHero(space.preferences).tagline ?? space.tagline?.trim() ?? ''
  const line = intro ? withoutAccentMarks(intro) : ''
  if (pageSlug === SITE_CONTACT_SLUG) return line ? `Contact ${brandName}. ${line}` : `Contact ${brandName}.`
  if (pageSlug === SITE_BOOK_SLUG) return line ? `Book a time with ${brandName}. ${line}` : `Book a time with ${brandName}.`
  return line || undefined
}

/** The Space's own header button (preferences.headerCta, else its type's default), pointed at the website:
 *  Book opens the site's Contact form, never Frequency (siteLocalHref). An owner's link to another site
 *  stays as they set it. */
/** What every website page's chrome reads: the Space's pages, its Contact and Book pages when served, the
 *  link map the sections resolve through, the header button and the tagline. Shared by the website's pages
 *  and its /admin pages, so the admin pages wear the same header and menu. */
export async function siteChromeBasics(space: Space, siteBase: string) {
  const origin = appOrigin()
  const hasContact = siteServesContactPage(space.preferences)
  // LIVE-835: the Book page reads the Space's services and windows; a Space that takes no bookings 404s.
  // Every page reads it: Book links on Home and in the header open /book only when it is served.
  const booking = await readSiteBooking(space.id)
  const pages = publishedWebsiteSnapshot(space.preferences)?.pages ?? readProfilePages(space.preferences)
  // One builder for this map and the Spotlight's (lib/sites/site-link-map.ts, LIVE-3881).
  const siteLinks: SiteLinkMap = await siteLinkMapFor(space, siteBase)
  const pageLinks = pages
    .filter((p) => p.slug !== HOME_SLUG && !hiddenFromMenu(space, p))
    .map((p) => ({ href: siteHref(siteBase, p.slug), label: p.label }))
  // LIVE-3176: a site page already named Contact (a kit's own contact page) is the menu's Contact; the automatic
  // /contact link would put a second Contact beside it. /contact is still served for the links that open it.
  const contactInMenu = hasContact && !pages.some((p) => p.slug !== HOME_SLUG && p.label.trim().toLowerCase() === 'contact')
  if (contactInMenu) pageLinks.push({ href: siteHref(siteBase, SITE_CONTACT_SLUG), label: 'Contact' })
  // LIVE-4895: the Give page is served, and named in the menu, while the Space has an open fund that can take a gift
  // (siteLinkMapFor sets giveHref). A page of the owner's own named `give` (or labelled Give) stands instead.
  const give = !!siteLinks.giveHref
  if (give) pageLinks.push({ href: siteHref(siteBase, SITE_GIVE_SLUG), label: 'Give' })
  return {
    give,
    origin,
    hasContact,
    contactInMenu,
    booking,
    pages,
    homeHref: siteHref(siteBase, HOME_SLUG),
    siteLinks,
    cta: siteCta(space, siteLinks),
    pageLinks,
    tagline: await readTagline(space.id),
  }
}

/** A page the menu leaves out: the kit's Services page while the Space lists no service (lib/sites/empty-services.ts). */
function hiddenFromMenu(space: Space, p: { slug: string }): boolean {
  const doc = 'doc' in p ? (p as { doc: unknown }).doc : readPageDoc(space.preferences, p.slug)
  return isEmptyServicesPage(p.slug, doc, readProfileData(space.preferences))
}

/** The Space's features the website can link on the Space page when it has no page of its own for them
 *  (lib/spaces/site-menu.ts). People is left out: it is a members-only page a site visitor cannot open. */
const SPACE_FEATURE_PATHS: Record<string, string> = {
  calendar: 'calendar',
  network: 'network',
  memberships: 'memberships',
  collaborators: 'collaborators',
  circles: 'circles',
  contact: 'contact',
  reviews: 'reviews',
  shop: 'shop',
}

/**
 * The website menu from the Space's SAVED menu (shared with the Space page, lib/spaces/site-menu.ts), or
 * null to keep the site's own automatic menu (no saved menu, or a plan without menu editing). The site
 * draws Home, the section anchors on Home (`homeNav`, only on Home), its pages, Contact and Book itself;
 * a Space feature or page the site has no page for links to it on the Space page, and a Home anchor
 * links back to Home from the other pages.
 */
export function siteMenuLinks(
  space: Space,
  chrome: { homeHref: string; pages: { slug: string; label: string }[]; hasContact: boolean; booking: { takesBookings: boolean }; origin: string },
  siteBase: string,
  homeNav: { anchor: string; label: string }[] = [],
): SiteLink[] | null {
  const catalog: MenuCatalogEntry[] = [
    { key: 'home', label: chrome.pages[0]?.label ?? 'Home', href: chrome.homeHref },
    ...homeNav.map((n) => ({ key: `anchor:${n.anchor}`, label: n.label, href: `${chrome.homeHref === '/' ? '' : chrome.homeHref}#${n.anchor}` })),
    ...chrome.pages.filter((p) => p.slug !== HOME_SLUG && !hiddenFromMenu(space, p)).map((p) => ({ key: `page:${p.slug}`, label: p.label, href: siteHref(siteBase, p.slug) })),
    ...(chrome.hasContact ? [{ key: 'feature:contact', label: 'Contact', href: siteHref(siteBase, SITE_CONTACT_SLUG) }] : []),
    ...(chrome.booking.takesBookings ? [{ key: 'feature:book', label: 'Book', href: siteHref(siteBase, SITE_BOOK_SLUG) }] : []),
  ]
  const spaceUrl = `${chrome.origin}/spaces/${space.slug}`
  const houseAnchors = new Set(Object.values(HOUSE_NAV).map((n) => n?.anchor))
  const fallbackHref = (key: string): string | null => {
    const [kind, id] = key.split(':')
    if (kind === 'feature' && SPACE_FEATURE_PATHS[id]) return `${spaceUrl}/${SPACE_FEATURE_PATHS[id]}`
    if (kind === 'page' && hasPage(space.preferences, id)) return `${spaceUrl}/${id}`
    if (kind === 'anchor' && houseAnchors.has(id)) return `${chrome.homeHref === '/' ? '' : chrome.homeHref}#${id}`
    return null
  }
  return resolveSiteMenu(readSiteMenu(space.preferences), catalog, 'website', { canEdit: spaceCanUseFullWebsite(space), fallbackHref })
}

/** What the website's header logo slot draws, from the shared header logo setting. */
export function siteLogo(space: Space, image: string | null): { logoUrl: string | null; logoMode: 'name' | 'avatar' | 'logo' } {
  const slot = headerLogoSlot(readHeaderLogo(space.preferences), image)
  return { logoUrl: slot.image, logoMode: slot.shape === 'logo' ? 'logo' : slot.shape === 'round' ? 'avatar' : 'name' }
}

/** A Menswork site's menu: its pages, the same on every page (the design system's site nav). */
export function mensworkSiteMenu(homeHref: string, pages: { label: string }[], pageLinks: { href: string; label: string }[]) {
  return [{ href: homeHref, label: pages[0]?.label ?? 'Home' }, ...pageLinks]
}

/** A Menswork website's blue admin links: the admin pages on the site's own host (base ``), else through
 *  the console's handoff, and the console's Leadership page as the labelled Frequency link. */
export function siteAdminLinks(origin: string, slug: string, siteBase: string, current: 'overview' | 'calendar' | 'editor' | null = null, theme?: 'network' | 'builder') {
  const page = (view: 'overview' | 'calendar' | 'editor') => (siteBase === '' ? `/admin/${view}` : `${origin}${siteAdminHandoffPath(slug, view)}`)
  return siteAdminNavLinks(
    {
      overview: page('overview'),
      calendar: page('calendar'),
      editor: page('editor'),
      // The Leadership page edits the overview, so only a theme that carries it links there (LIVE-3874).
      console: theme === 'network' || theme === 'builder' ? `${origin}/spaces/${slug}/manage` : `${origin}/spaces/${slug}/manage/leadership`,
      // SCAN-970: who may see these links. The site's own host asks its pass cookie; Frequency's host the session.
      check: siteBase === '' ? '/admin/session' : `${origin}/api/sites/${slug}/admin-session`,
    },
    current,
    theme,
  )
}

function siteCta(space: Space, links: SiteLinkMap): { label: string; href: string; external: boolean } | null {
  const pref = readHeaderCtaPreference(space.preferences)
  const resolved = resolveHeaderCta(pref, `/spaces/${space.slug}`, defaultPrimaryCtaLabel(space.type))
  // SCAN-970 (owner 2026-10-16: "Make the membership button jump to the membership section of the site"):
  // the default "Become a member" button, or a Join / Memberships button, lands on Home's membership
  // section when Home has one, rather than the contact page or Frequency.
  const anchor = !pref || (pref.kind === 'function' && (pref.function === 'join' || pref.function === 'memberships'))
    ? siteMembershipAnchor(publishedWebsiteSnapshot(space.preferences)?.pages.find((p) => p.slug === HOME_SLUG)?.doc ?? readPageDoc(space.preferences, HOME_SLUG))
    : null
  if (anchor) return { label: resolved.label, href: `${links.siteBase}/#${anchor}`, external: false }
  const to = siteLocalHref(resolved.href, links)
  return to ? { label: resolved.label, ...to } : null
}

/** The anchor of Home's membership section (a section anchored `membership` or `memberships`, or the
 *  Network tiers block), or null when Home has none. Pure. */
export function siteMembershipAnchor(doc: unknown): string | null {
  const content = doc && typeof doc === 'object' ? (doc as { content?: unknown }).content : null
  if (!Array.isArray(content)) return null
  let tiers: string | null = null
  for (const block of content) {
    const props = block && typeof block === 'object' ? (block as { props?: Record<string, unknown> }).props : null
    const anchor = typeof props?.anchor === 'string' ? props.anchor.trim() : ''
    if (!/^[a-z0-9][a-z0-9_-]*$/i.test(anchor)) continue
    if (/^memberships?$/i.test(anchor)) return anchor
    if (!tiers && (block as { type?: unknown }).type === 'NetworkTiers') tiers = anchor
  }
  return tiers
}

/** Whether the owner picked a page theme (preferences.theme). Unset, the site wears the house faces. */
function hasChosenTheme(prefs: unknown): boolean {
  return !!prefs && typeof prefs === 'object' && typeof (prefs as Record<string, unknown>).theme === 'string'
}

/** The operator's saved Home arrangement, read exactly as the public page reads it. FAIL-SAFE: a
 *  malformed or absent node parses to null, and `?? {}` keeps the grid truthy so the renderer resolves
 *  the kind's starter layout instead of its flat fallback. */
function profileGrid(prefs: unknown): EntityLayout {
  const rawLayout =
    prefs && typeof prefs === 'object' && !Array.isArray(prefs)
      ? (prefs as Record<string, unknown>).profileLayout
      : null
  // A node-native layout (placements and bags stored on nodes) is read back as string cells and bags: the
  // house Home and Contact builders read the legacy shape, and drew only the hero without this.
  return legacyViewOf(parseEntityLayout(rawLayout) ?? {})
}

function SiteComingSoon({ brandName, profileHref }: { brandName: string; profileHref: string }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas px-6 py-16 text-text">
      <div className="w-full max-w-md text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-card bg-primary-bg text-primary-strong">
          <Radio className="h-7 w-7" aria-hidden />
        </span>
        <h1 className="mt-6 font-display text-display-h3 font-bold tracking-tight text-text">Coming soon</h1>
        <p className="mt-3 text-body leading-relaxed text-muted">
          The standalone website for {brandName} is on its way. For now, everything lives on the{' '}
          {brandName} page on Frequency.
        </p>
        <Link
          href={profileHref}
          className={buttonClasses('primary', 'md', 'mt-8')}
        >
          Visit {brandName} on Frequency
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
    </main>
  )
}
