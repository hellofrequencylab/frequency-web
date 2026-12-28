import type { ShearSpotlightEvent } from '@/lib/spotlight/shear-space-page'
import type { ReactNode } from 'react'
import Image from 'next/image'
import { memberSpaceFonts } from '@/lib/theme/site-style'
import { spotlightSurface } from '@/lib/theme/surface'
import Link from 'next/link'
import type { Space } from '@/lib/spaces/types'
import { getInitials } from '@/lib/utils'
import { AccentScope } from '@/components/spaces/accent-scope'
import { frequencyAccentVars, resolveAccentVars } from '@/lib/spaces/accent'
import { defaultAccentForType } from '@/lib/spaces/profile-config'
import { toProfileContext } from '@/lib/spaces/profile-modules'
import { readSpaceSpotlight, spaceSpotlightGrid, spotlightSiteGrid } from '@/lib/spaces/spotlight'
import { markSpotlightRender } from '@/lib/spaces/spotlight-site'
import { spotlightWearsTheme, ThemedSpaceSpotlight } from '@/components/spotlight/themed-space-spotlight'
import { travelSpaceLive } from '@/components/spotlight/travel-kit-layouts'
import { listPublicSpaceCatalog } from '@/lib/commerce/products'
import { spaceFunctionDef, spaceFunctionEnabled } from '@/lib/spaces/functions'
import { loadMensworkLive } from '@/lib/sites/menswork-data'
import type { MeldSpotlightEvent } from '@/lib/spotlight/meld-space-page'
import type { HofSpotlightEvent } from '@/lib/spotlight/hof-space-page'
import { getSpaceContentData, getSpaceSectionPresence } from '@/lib/spaces/content-data'
import { spaceHasActiveMembershipTiers } from '@/lib/spaces/memberships'
import { mayWearTheme, readSiteStyle } from '@/lib/theme/site-style'
import { SpaceProfileModules } from '@/components/widgets/space-profile/space-profile-modules'
import { liveSiteLinkMap } from '@/lib/sites/site-link-map'
import { SiteLinkScope } from '@/components/spotlight/site-link-scope'
import { spaceFactsFromGrid } from '@/lib/spotlight/space-kit-page'
import { DANIEL_TYACK_FONT_CLASS } from '@/components/sites/daniel-tyack-fonts'
import { danielTyackEditorPreviewCss } from '@/components/sites/daniel-tyack-css'
import { DanielTyackSpotlight } from '@/components/spotlight/daniel-tyack-spotlight'
import { inSpotlightRender, spotlightSiteLinks } from '@/lib/spaces/spotlight-site'
import { SPOTLIGHT_CLICK_PATH } from '@/lib/sites/host'
import { spotlightLinkTarget } from '@/lib/spaces/spotlight-link-target'
import { CountedLinkScope } from '@/components/spotlight/counted-link-scope'

// THE SPACE SPOTLIGHT PAGE: a Space's one-column link page (lib/spaces/spotlight.ts). The identity header
// mirrors the member Spotlight's (logo, name, tagline, centered), wearing the Space's own accent and page
// theme; the body is the SAME Space block renderer the Space page and website use, fed the Spotlight's own
// layout. Every booking, purchase, lead and membership a block starts runs through the Space's existing
// flows, so the console stays the one place they are managed. Server Component, no viewer reads.

/** The Space's accent and page theme, the frame every Spotlight render (public page, console preview) wears. */
export function SpotlightAccent({ space, children }: { space: Space; children: ReactNode }) {
  return (
    <AccentScope
      vars={resolveAccentVars(space.brandAccent, defaultAccentForType(space.type))}
      theme={memberSpaceFonts(space.preferences)}
      fqAccent={frequencyAccentVars(space.brandAccent)}
      surface={spotlightSurface(space.preferences, space.plan)}
    >
      {children}
    </AccentScope>
  )
}

/** The identity header: logo (or initials), name and tagline, centered. Shared with the console preview. */
export function SpotlightHeader({ space, tagline }: { space: Space; tagline: string | null }) {
  const brandName = space.brandName?.trim() || space.name
  const logo = space.brandLogoUrl ?? null
  return (
    <header className="flex flex-col items-center pt-10 text-center">
      {logo ? (
        <Image
          src={logo}
          alt={brandName}
          width={112}
          height={112}
          className="h-28 w-28 rounded-pill object-cover ring-4 ring-canvas lift-1"
        />
      ) : (
        <div className="flex h-28 w-28 items-center justify-center rounded-pill bg-primary-bg text-display-h3 font-bold text-primary-strong ring-4 ring-canvas lift-1">
          {getInitials(brandName)}
        </div>
      )}
      <h1 className="mt-4 text-page-title font-bold text-text">{brandName}</h1>
      {tagline && <p className="mt-1 max-w-md text-pretty text-body-sm text-muted">{tagline}</p>}
    </header>
  )
}

/** `appOrigin` is set on a website host (LIVE-855): the grid keeps only the blocks a stand-alone site shows,
 *  and the one Frequency link, the footer, is absolute and labeled as Frequency's. */
export async function SpaceSpotlight({
  space,
  tagline,
  appOrigin,
}: {
  space: Space
  tagline: string | null
  appOrigin?: string
}) {
  markSpotlightRender()
  const saved = spaceSpotlightGrid(readSpaceSpotlight(space.preferences))
  // A Space with a live website sends every Spotlight door to that website, never to Frequency (LIVE-3881).
  const siteMap = await liveSiteLinkMap(space).catch(() => null)
  const toSite = (body: ReactNode) => (siteMap ? <SiteLinkScope map={siteMap}>{body}</SiteLinkScope> : body)
  const grid = appOrigin ? spotlightSiteGrid(saved) : saved

  // The private Daniel Tyack theme (LIVE-4517) draws its own Spotlight in the danieltyack.com kit: links in the owner's
  // order (the "main" one as the big button), the About, and the kit's contact form. Only the Space it was drawn for.
  const siteTheme = readSiteStyle(space.preferences).theme
  if (siteTheme === 'daniel-tyack' && mayWearTheme('daniel-tyack', space.slug)) {
    const name = space.brandName?.trim() || space.name
    const facts = spaceFactsFromGrid({ slug: space.slug, name, tagline, appOrigin, place: space.city ?? null }, saved.content)
    const links = facts.links.map((l) => ({ label: l.label, url: l.url, main: l.style === 'main' }))
    let body: ReactNode = <DanielTyackSpotlight slug={space.slug} name={name} tagline={tagline} about={space.about?.trim() || null} links={links} homeHref={appOrigin ? `${appOrigin}/` : '/'} />
    // On a published Spotlight the owner's links count their presses (LIVE-2327), as on every other theme.
    if (inSpotlightRender() && links.length) {
      const targets = Object.fromEntries(links.map((l) => [l.url, spotlightLinkTarget(l.url)]))
      body = <CountedLinkScope beacon={{ url: spotlightSiteLinks() ? SPOTLIGHT_CLICK_PATH : '/api/spotlight/click', space: space.id }} targets={targets}>{body}</CountedLinkScope>
    }
    return (
      <div className={DANIEL_TYACK_FONT_CLASS}>
        <style>{danielTyackEditorPreviewCss()}</style>
        {toSite(body)}
      </div>
    )
  }

  // A Space on a theme with whole-page layouts wears its owner's pick (default: the theme's Stack). The console preview draws
  // the very same component, so the editor and this page cannot disagree.
  if (spotlightWearsTheme(space)) {
    // Travel draws the Space's own trips, team and doors (LIVE-3233), so it alone reads the Space's live rows here: the same
    // request-cached read the Space page makes.
    // Its gift card and shop rows (LIVE-4913) come from the public catalog, read only while the shop is on; a failed read draws none.
    const travel = readSiteStyle(space.preferences).theme === 'travel'
    const shopOn = travel && (() => {
      const def = spaceFunctionDef('shop')
      return !!def && spaceFunctionEnabled(space, def)
    })()
    const travelLive = travel
      ? await Promise.all([getSpaceContentData(space.id, { name: space.name, type: space.type, slug: space.slug }), shopOn ? listPublicSpaceCatalog(space.id).catch(() => []) : Promise.resolve([])]).then(([data, products]) =>
          travelSpaceLive(data, appOrigin ?? '', new Date(), products),
        )
      : null
    // Meld's Calendar first draws the Space's real upcoming gatherings (LIVE-3384), and Co-Work's the same (LIVE-4284); a failed
    // read draws the empty calendar.
    const meldEvents: MeldSpotlightEvent[] | undefined = ['meld', 'cowork'].includes(readSiteStyle(space.preferences).theme)
      ? (await loadMensworkLive(space.id, { events: true, circles: false, journeys: false }).catch(() => null))?.events.map((e) => ({ title: e.title, href: `${appOrigin ?? ''}/events/${e.slug}`, startsAt: e.startsAt, town: null })) ?? []
      : undefined
    // Hearts on Fire's Calendar first does the same (LIVE-3403).
    const hofEvents: HofSpotlightEvent[] | undefined = readSiteStyle(space.preferences).theme === 'hearts-on-fire'
      ? (await loadMensworkLive(space.id, { events: true, circles: false, journeys: false }).catch(() => null))?.events.map((e) => ({ title: e.title, href: `${appOrigin ?? ''}/events/${e.slug}`, startsAt: e.startsAt, town: null })) ?? []
      : undefined
    // The Celestial Table's looks read its next live feast and Calendar first its real feasts.
    const ctEvents = readSiteStyle(space.preferences).theme === 'celestial-table'
      ? (await loadMensworkLive(space.id, { events: true, circles: false, journeys: false }).catch(() => null))?.events ?? []
      : undefined
    // Shear's looks read the Space's next live gatherings for the next-up ticket and Calendar first; Boutique's (its public twin) too.
    const shearEvents: ShearSpotlightEvent[] | undefined = (readSiteStyle(space.preferences).theme === 'shear' || readSiteStyle(space.preferences).theme === 'boutique')
      ? (await loadMensworkLive(space.id, { events: true, circles: false, journeys: false }).catch(() => null))?.events.map((e) => ({ title: e.title, href: `${appOrigin ?? ''}/events/${e.slug}`, startsAt: e.startsAt, place: e.location?.trim() || null })) ?? []
      : undefined
    // Which of the Space's pages have something on them, so a kit door never opens an empty Book, Events, Reviews or
    // Circles page (2026-12-09 theme pass). The same request-cached read the Space page makes; a failed read keeps every door.
    // Plans counts too (LIVE-3348): a new Space's "Plans" door opened an empty memberships page.
    const [present, plans] = await Promise.all([
      getSpaceSectionPresence(space.id, space.slug).catch(() => null),
      spaceHasActiveMembershipTiers(space.id).catch(() => null),
    ])
    const presence = present ? { book: present.booking, events: present.events, reviews: present.reviews, circles: present.circles, ...(plans === null ? {} : { memberships: plans }) } : undefined
    return (
      <SpotlightAccent space={space}>
        <div className="min-h-screen bg-canvas">
          {toSite(<ThemedSpaceSpotlight space={space} tagline={tagline} saved={saved} appOrigin={appOrigin} travelLive={travelLive} meldEvents={meldEvents} hofEvents={hofEvents} ctEvents={ctEvents} shearEvents={shearEvents} presence={presence} />)}
        </div>
      </SpotlightAccent>
    )
  }

  return (
    <SpotlightAccent space={space}>
      <div className="min-h-screen bg-canvas">
        <main className="mx-auto max-w-xl px-4 pb-16">
          <SpotlightHeader space={space} tagline={tagline} />

          <div className="mt-8">
            {toSite(<SpaceProfileModules space={toProfileContext(space)} grid={grid} />)}
          </div>

          <footer className="mt-12 text-center">
            <Link href={appOrigin ? `${appOrigin}/` : '/'} className="text-meta text-subtle transition-colors hover:text-muted">
              Made on Frequency
            </Link>
          </footer>
        </main>
      </div>
    </SpotlightAccent>
  )
}
