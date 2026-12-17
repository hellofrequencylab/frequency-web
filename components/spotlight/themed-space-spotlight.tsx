import type { ReactNode } from 'react'
import type { Space } from '@/lib/spaces/types'
import { toProfileContext } from '@/lib/spaces/profile-modules'
import { readSpaceSpotlight, spotlightSiteGrid } from '@/lib/spaces/spotlight'
import { readSiteStyle } from '@/lib/theme/site-style'
import { HOUSE_KIT_OPT_IN, asSpotlightLook, spaceLayoutId, spaceLooksFor, type SpotlightLook } from '@/lib/spotlight/layouts'
import { HouseKitSpotlightLayout } from '@/components/spotlight/house-kit-layouts'
import { houseKitSpotlightContent, isHouseKitTheme } from '@/lib/spotlight/house-kit-content'
import { WILDHEART_FONT_CLASS } from '@/components/sites/wildheart-fonts'
import { MIDNIGHT_FONT_CLASS } from '@/components/sites/midnight-fonts'
import { AIDEN_TYACK_FONT_CLASS } from '@/components/sites/aiden-tyack-fonts'
import { JUV_FONT_CLASS } from '@/components/sites/jack-up-the-vibe-fonts'
import { overlaySpaceOnKit, spaceFactsFromGrid, type SpaceSpotlightFacts, type SpotlightPresence } from '@/lib/spotlight/space-kit-page'
import { presetForAccent } from '@/lib/spotlight/space-accent'
import { SpaceProfileModules } from '@/components/widgets/space-profile/space-profile-modules'
import { NewWorldKitSpotlightLayout } from '@/components/spotlight/new-world-kit-layouts'
import { NEW_WORLD_FONT_CLASS } from '@/components/sites/new-world-fonts'
import { newWorldKitSpotlightContent, newWorldLinkPageContent, newWorldProfilePageContent } from '@/lib/spotlight/new-world-kit-content'
import { CyberWitchKitSpotlightLayout } from '@/components/spotlight/cyberwitch-kit-layouts'
import { CYBERWITCH_FONT_CLASS } from '@/components/sites/cyberwitch-fonts'
import { cyberwitchSpacePage } from '@/lib/spotlight/cyberwitch-space-page'
import { MindlessKitSpotlightLayout } from '@/components/spotlight/mindless-kit-layouts'
import { MINDLESS_FONT_CLASS } from '@/components/sites/mindless-fonts'
import { mindlessSpacePage } from '@/lib/spotlight/mindless-space-page'
import { ServicesKitSpotlightLayout } from '@/components/spotlight/services-kit-layouts'
import { SERVICES_FONT_CLASS } from '@/components/sites/services-fonts'
import { servicesKitSpotlightContent } from '@/lib/spotlight/services-kit-content'
import { DesignerKitSpotlightLayout } from '@/components/spotlight/designer-kit-layouts'
import { designerKitSpotlightContent, designerProfileForAccent } from '@/lib/spotlight/designer-kit-content'
import { TempleKitSpotlightLayout } from '@/components/spotlight/temple-kit-layouts'
import { TEMPLE_FONT_CLASS } from '@/components/sites/temple-fonts'
import { templeKitSpotlightContent } from '@/lib/spotlight/temple-kit-content'
import { FreeHumanSpotlightLayout } from '@/components/spotlight/free-human-layouts'
import { FREE_HUMAN_FONT_CLASS } from '@/components/sites/free-human-fonts'
import { freeHumanSpotlightContent } from '@/lib/spotlight/free-human-content'
import { NetworkKitSpotlightLayout } from '@/components/spotlight/network-kit-layouts'
import { networkKitSpotlightContent } from '@/lib/spotlight/network-kit-content'
import { NEW_WORLD_ACCENTS } from '@/lib/theme/new-world'
import { SERVICES_ACCENTS } from '@/lib/theme/services'
import { NETWORK_KIT_SCHEMES } from '@/lib/theme/network-kit'
import { TEMPLE_KIT_PROFILES } from '@/lib/theme/temple-kit'
import { FREE_HUMAN_PROFILES } from '@/lib/theme/free-human'
import { inSpotlightRender, spotlightSiteLinks } from '@/lib/spaces/spotlight-site'
import { SPOTLIGHT_CLICK_PATH } from '@/lib/sites/host'
import { spotlightLinkTarget } from '@/lib/spaces/spotlight-link-target'
import { CountedLinkScope } from '@/components/spotlight/counted-link-scope'
import { siteSubdomainHost } from '@/lib/sites/host'
import { CopperArmoryKitSpotlightLayout } from '@/components/spotlight/copper-armory-kit-layouts'
import { COPPER_ARMORY_FONT_CLASS } from '@/components/sites/copper-armory-fonts'
import { ALLOY_FONT_CLASS } from '@/components/sites/alloy-fonts'
import { copperArmorySpacePage } from '@/lib/spotlight/copper-armory-space-page'
import { AlloyKitSpotlightLayout } from '@/components/spotlight/alloy-kit-layouts'
import { alloySpacePage } from '@/lib/spotlight/alloy-space-page'
import type { AlloyKitLayoutId, CopperArmoryKitLayoutId, TravelKitLayoutId } from '@/lib/spotlight/layouts'
import { TravelKitSpotlightLayout } from '@/components/spotlight/travel-kit-layouts'
import { TRAVEL_FONT_CLASS } from '@/components/sites/travel-fonts'
import { travelSpacePage, type TravelSpaceLive } from '@/lib/spotlight/travel-space-page'
import { MeldKitSpotlightLayout } from '@/components/spotlight/meld-kit-layouts'
import { meldSpacePage, type MeldSpotlightEvent } from '@/lib/spotlight/meld-space-page'
import { CoworkKitSpotlightLayout } from '@/components/spotlight/cowork-kit-layouts'
import { coworkSpacePage } from '@/lib/spotlight/cowork-space-page'
import type { MeldKitLayoutId, CoworkKitLayoutId, HofKitLayoutId, CelestialTableKitLayoutId, ShearKitLayoutId, BoutiqueKitLayoutId } from '@/lib/spotlight/layouts'
import { CelestialTableKitSpotlightLayout } from '@/components/spotlight/celestial-table-kit-layouts'
import { ShearKitSpotlightLayout } from '@/components/spotlight/shear-kit-layouts'
import { SHEAR_FONT_CLASS } from '@/components/sites/shear-fonts'
import { shearSpacePage, type ShearSpotlightEvent } from '@/lib/spotlight/shear-space-page'
import { BoutiqueKitSpotlightLayout } from '@/components/spotlight/boutique-kit-layouts'
import { BOUTIQUE_FONT_CLASS } from '@/components/sites/boutique-fonts'
import { boutiqueSpacePage } from '@/lib/spotlight/boutique-space-page'
import { ctSpacePage } from '@/lib/spotlight/ct-space-page'
import type { MwEvent } from '@/lib/sites/menswork-data'
import { HofKitSpotlightLayout } from '@/components/spotlight/hearts-on-fire-kit-layouts'
import { hofSpacePage, type HofSpotlightEvent } from '@/lib/spotlight/hof-space-page'

// THE THEMED SPACE SPOTLIGHT. One component draws a Space's Spotlight on any theme that has whole-page layouts (New World,
// Services, Network, Designer, Temple, Free Human, CyberWitch, Mindless, the private Copper Armory and Travel), in the look the owner picked in the console (default: the
// theme's Stack). The public page (components/spotlight/space-spotlight.tsx) and the console preview
// (app/(main)/spaces/[slug]/manage/spotlight/page.tsx) both draw THIS, so what the editor shows is what the link shows.
// The owner's Links become the doors and the Button the main call; every other Spotlight block (About, Contact form, ...)
// keeps its real renderer below. Bold, Wildheart and Nocturne share the house layouts (LIVE-2357) and are drawn here only once
// the owner has picked a look, so a Space already on one of them keeps its block page until its owner chooses.

/** True when this Space's theme has whole-page Spotlight layouts. */
export function spotlightWearsTheme(space: Pick<Space, 'preferences'>): boolean {
  const theme = readSiteStyle(space.preferences).theme
  if (spaceLooksFor(theme).length === 0) return false
  return !HOUSE_KIT_OPT_IN.has(theme) || asSpotlightLook(readSpaceSpotlight(space.preferences).look) !== null
}

/** The look a Space's Spotlight wears: the owner's pick when the theme offers it, else the Stack. */
export function spotlightLookOf(space: Pick<Space, 'preferences'>): SpotlightLook {
  const stored = asSpotlightLook(readSpaceSpotlight(space.preferences).look)
  const theme = readSiteStyle(space.preferences).theme
  return stored && spaceLooksFor(theme).some((l) => l.look === stored) ? stored : 'stack'
}

type Grid = ReturnType<typeof import('@/lib/spaces/spotlight').spaceSpotlightGrid>

/** The grid without the rows the layout itself draws (the Links, and the Button when it is the main call). */
function restOf(grid: Grid, drop: ReadonlySet<string>): Grid {
  const rest: Grid = { ...grid, rows: (grid.rows ?? []).filter((r) => !r.cells.every((c) => c.every((id) => drop.has(id)))) }
  if (grid.nodes) rest.nodes = { ...grid.nodes, rows: grid.nodes.rows.filter((r) => !r.cells.every((c) => c.every((n) => drop.has(n.type)))) }
  return rest
}

/** Draws the Space's Spotlight in its theme's look. `saved` is the Space's own saved grid (never the website-narrowed one:
 *  the layouts draw the owner's links, and the leftover blocks narrow themselves on a website host). */
export function ThemedSpaceSpotlight({ space, tagline, saved, appOrigin, travelLive, meldEvents, hofEvents, ctEvents, shearEvents, presence }: { space: Space; tagline: string | null; saved: Grid; appOrigin?: string; travelLive?: TravelSpaceLive | null; meldEvents?: MeldSpotlightEvent[]; hofEvents?: HofSpotlightEvent[]; ctEvents?: MwEvent[]; shearEvents?: ShearSpotlightEvent[]; presence?: SpotlightPresence }): ReactNode {
  const theme = readSiteStyle(space.preferences).theme
  const look = spotlightLookOf(space)
  const layout = spaceLayoutId(theme, look)
  if (!layout) return null
  const name = space.brandName?.trim() || space.name
  const facts: SpaceSpotlightFacts = { ...spaceFactsFromGrid({ slug: space.slug, name, tagline, appOrigin, place: space.city ?? null }, saved.content), ...(presence ? { has: presence } : {}) }
  const portrait = space.brandLogoUrl ?? undefined
  const cover = space.coverImageUrl ?? undefined
  const photo = cover ?? portrait
  const accent = space.brandAccent
  const email = (space.preferences as { profileData?: { email?: unknown } } | null)?.profileData?.email
  // The button the layout draws as its main call is dropped from the blocks below; the Profile look on New World keeps it there.
  let drop = new Set(['links'])
  const wrap = (fonts: string | undefined, inner: ReactNode, main = true) => (
    <div className={`spotlight-root relative${fonts ? ` ${fonts}` : ''}`}>
      {main ? <main className="relative mx-auto max-w-xl">{inner}</main> : inner}
    </div>
  )
  let body: ReactNode = null

  if (theme === 'cyberwitch') {
    const c = cyberwitchSpacePage(space, tagline, saved.content, appOrigin)
    if (!c) return null
    if (facts.button) drop = new Set(['links', 'button'])
    body = wrap(CYBERWITCH_FONT_CLASS, <CyberWitchKitSpotlightLayout layout={layout as `cyberwitch-kit:${SpotlightLook}`} content={c} />)
  } else if (theme === 'copper-armory') {
    // The private Conscious Copper Armory theme (LIVE-3172): its own six looks; with no links the doors open the website.
    const siteHost = siteSubdomainHost(space.slug)
    const c = copperArmorySpacePage(space, facts, siteHost ? `https://${siteHost}` : `${appOrigin ?? ''}/spaces/${space.slug}`)
    if (!c) return null
    if (facts.button) drop = new Set(['links', 'button'])
    body = wrap(COPPER_ARMORY_FONT_CLASS, <CopperArmoryKitSpotlightLayout layout={layout as CopperArmoryKitLayoutId} content={c} />, false)
  } else if (theme === 'alloy') {
    // Alloy (LIVE-4290): the forge's six looks in the owner's metal, drawn only from the Space's own links and button.
    const siteHost = space.domain?.trim() || siteSubdomainHost(space.slug)
    const c = alloySpacePage(space, facts, siteHost ? `https://${siteHost}` : `${appOrigin ?? ''}/spaces/${space.slug}`)
    if (!c) return null
    if (facts.button) drop = new Set(['links', 'button'])
    body = wrap(ALLOY_FONT_CLASS, <AlloyKitSpotlightLayout layout={layout as AlloyKitLayoutId} content={c} />, false)
  } else if (theme === 'meld') {
    // The private Meld theme (LIVE-3384): the export's own six looks. The doors are Meld's (Find a Circle, Start one, Ask
    // the room), so the owner's Links and Button keep their own blocks below; the website is the doors' home when it is live.
    const siteHost = space.domain?.trim() || siteSubdomainHost(space.slug)
    const origin = appOrigin ?? ''
    const c = meldSpacePage(space, origin, siteHost ? `https://${siteHost}` : `${origin}/spaces/${space.slug}`, meldEvents ?? [])
    if (!c) return null
    drop = new Set()
    body = wrap(undefined, <MeldKitSpotlightLayout layout={layout as MeldKitLayoutId} content={c} />, false)
  } else if (theme === 'cowork') {
    // The public Co-Work theme (LIVE-4284): Meld's six looks wearing the Space's own name, logo and tagline. The doors are
    // the kit's (Find a table, Ways to meet, Join free, Host), so the owner's Links and Button keep their own blocks below.
    const siteHost = space.domain?.trim() || siteSubdomainHost(space.slug)
    const origin = appOrigin ?? ''
    const c = coworkSpacePage(space, tagline, origin, siteHost ? `https://${siteHost}` : `${origin}/spaces/${space.slug}`, meldEvents ?? [])
    if (!c) return null
    drop = new Set()
    body = wrap(undefined, <CoworkKitSpotlightLayout layout={layout as CoworkKitLayoutId} content={c} accent={accent} />, false)
  } else if (theme === 'hearts-on-fire') {
    // The private Hearts on Fire theme (LIVE-3403): the export's own looks. The doors are the Program's (the calendar, the
    // Circles, the year, Start one, Ask), so the owner's Links and Button keep their own blocks below.
    const siteHost = space.domain?.trim() || siteSubdomainHost(space.slug)
    const origin = appOrigin ?? ''
    const c = hofSpacePage(space, origin, siteHost ? `https://${siteHost}` : `${origin}/spaces/${space.slug}`, hofEvents ?? [])
    if (!c) return null
    drop = new Set()
    body = wrap(undefined, <HofKitSpotlightLayout layout={layout as HofKitLayoutId} content={c} />, false)
  } else if (theme === 'shear') {
    // The private Shear theme: the design system's own six looks, each in its paired door style, with the next live gathering.
    // The doors are the studio's (Book, the salon, memberships and gifts, the Collective), so the owner's Links keep their own blocks below.
    const siteHost = space.domain?.trim() || siteSubdomainHost(space.slug)
    const origin = appOrigin ?? ''
    const c = shearSpacePage(space, tagline, origin, siteHost ? `https://${siteHost}` : `${origin}/spaces/${space.slug}`, shearEvents ?? [])
    if (!c) return null
    drop = new Set()
    body = wrap(undefined, <div className={SHEAR_FONT_CLASS}><ShearKitSpotlightLayout layout={layout as ShearKitLayoutId} content={c} /></div>, false)
  } else if (theme === 'boutique') {
    // The public Boutique theme (LIVE-4281): Shear's six looks with the Space's own logo (or its initial), its next live events,
    // and neutral studio doors (Book, the salon, memberships and gifts, the team), so the owner's Links keep their own blocks below.
    const siteHost = space.domain?.trim() || siteSubdomainHost(space.slug)
    const origin = appOrigin ?? ''
    const c = boutiqueSpacePage(space, tagline, origin, siteHost ? `https://${siteHost}` : `${origin}/spaces/${space.slug}`, shearEvents ?? [])
    if (!c) return null
    drop = new Set()
    body = wrap(undefined, <div className={BOUTIQUE_FONT_CLASS}><BoutiqueKitSpotlightLayout layout={layout as BoutiqueKitLayoutId} content={c} /></div>, false)
  } else if (theme === 'celestial-table') {
    // The private Celestial Table theme: the export's own looks, with the next live feast. The doors are the Program's (a seat,
    // the feasts, Join the year, Host, Moon notes), so the owner's Links and Button keep their own blocks below.
    const siteHost = space.domain?.trim() || siteSubdomainHost(space.slug)
    const origin = appOrigin ?? ''
    const c = ctSpacePage(space, origin, siteHost ? `https://${siteHost}` : `${origin}/spaces/${space.slug}`, ctEvents ?? [])
    if (!c) return null
    drop = new Set()
    body = wrap(undefined, <CelestialTableKitSpotlightLayout layout={layout as CelestialTableKitLayoutId} content={c} />, false)
  } else if (theme === 'travel') {
    // Travel (LIVE-3233): the doors are the feature map's, one per function the Space has on, so the owner's Links and Button
    // keep their own blocks below. Null while the theme is held back from the Space.
    const c = travelSpacePage(space, facts, travelLive ?? null)
    if (!c) return null
    drop = new Set()
    body = wrap(TRAVEL_FONT_CLASS, <TravelKitSpotlightLayout layout={layout as TravelKitLayoutId} content={c} accent={accent} />, false)
  } else if (theme === 'mindless') {
    const c = mindlessSpacePage(space, tagline, saved.content, appOrigin)
    if (!c) return null
    if (facts.button) drop = new Set(['links', 'button'])
    body = wrap(MINDLESS_FONT_CLASS, <MindlessKitSpotlightLayout layout={layout as `mindless-kit:${SpotlightLook}`} content={c} />)
  } else if (theme === 'new-world') {
    const nwAccent = presetForAccent(NEW_WORLD_ACCENTS, accent) ?? undefined
    let c
    if (look === 'profile') {
      c = newWorldProfilePageContent({ name, tagline, about: null, portrait: portrait ?? null, cover: cover ?? null, accent: nwAccent, links: facts.links, linkStyle: facts.linkStyle })
    } else if (facts.links.length) {
      c = newWorldLinkPageContent({ name, tagline, photo: photo ?? null, messageHref: typeof email === 'string' && email.includes('@') ? `mailto:${email.trim()}` : null, links: facts.links, linkStyle: facts.linkStyle, closing: facts.button })
      if (facts.button) drop = new Set(['links', 'button'])
    } else {
      c = overlaySpaceOnKit(newWorldKitSpotlightContent('general', { name, sample: false, accent: nwAccent, photo }), facts)
    }
    body = wrap(NEW_WORLD_FONT_CLASS, <NewWorldKitSpotlightLayout layout={layout as `new-world-kit:${SpotlightLook}`} content={c} />)
  } else if (theme === 'services') {
    const c = overlaySpaceOnKit(servicesKitSpotlightContent('general', { name, sample: false, accent: presetForAccent(SERVICES_ACCENTS, accent) ?? undefined, photo }), facts)
    if (facts.button) drop = new Set(['links', 'button'])
    body = wrap(SERVICES_FONT_CLASS, <ServicesKitSpotlightLayout layout={layout as `services-kit:${SpotlightLook}`} content={{ ...c, owner: name, role: tagline ?? '', story: '' }} />)
  } else if (theme === 'designer') {
    const c = overlaySpaceOnKit(designerKitSpotlightContent(designerProfileForAccent(accent) ?? 'general', { name, sample: false, photo }), facts)
    if (facts.button) drop = new Set(['links', 'button'])
    body = wrap(undefined, <DesignerKitSpotlightLayout layout={layout as `designer-kit:${SpotlightLook}`} content={c} />, false)
  } else if (theme === 'temple-kit') {
    const c = overlaySpaceOnKit(templeKitSpotlightContent(presetForAccent(TEMPLE_KIT_PROFILES, accent) ?? 'general', { name, sample: false, photo }), facts)
    if (facts.button) drop = new Set(['links', 'button'])
    body = wrap(TEMPLE_FONT_CLASS, <TempleKitSpotlightLayout layout={layout as `temple-kit:${SpotlightLook}`} content={portrait ? { ...c, portrait } : c} />)
  } else if (theme === 'free-human') {
    const c = overlaySpaceOnKit(freeHumanSpotlightContent(presetForAccent(FREE_HUMAN_PROFILES, accent) ?? 'general', { name, sample: false, photo }), facts)
    if (facts.button) drop = new Set(['links', 'button'])
    body = wrap(FREE_HUMAN_FONT_CLASS, <FreeHumanSpotlightLayout layout={layout as `free-human:${SpotlightLook}`} content={portrait ? { ...c, portrait } : c} />)
  } else if (isHouseKitTheme(theme)) {
    const c = overlaySpaceOnKit(houseKitSpotlightContent(theme, { name, sample: false, accent: accent ?? undefined, photo, portrait }), facts)
    if (facts.button) drop = new Set(['links', 'button'])
    const fonts = theme === 'wildheart' ? WILDHEART_FONT_CLASS : theme === 'midnight' ? MIDNIGHT_FONT_CLASS : theme === 'aiden-tyack' || theme === 'craftsman' ? AIDEN_TYACK_FONT_CLASS : theme === 'jack-up-the-vibe' ? JUV_FONT_CLASS : undefined
    body = wrap(fonts, <HouseKitSpotlightLayout layout={layout} content={c} />)
  } else if (theme === 'network-kit') {
    const raw = networkKitSpotlightContent('general', { name, sample: false, photo })
    const c = overlaySpaceOnKit({ ...raw, scheme: presetForAccent(NETWORK_KIT_SCHEMES, accent) ?? raw.scheme }, facts)
    if (facts.button) drop = new Set(['links', 'button'])
    body = wrap(undefined, <NetworkKitSpotlightLayout layout={layout as `network-kit:${SpotlightLook}`} content={c} />)
  } else {
    return null
  }

  // On a published Spotlight the owner's links count their presses (LIVE-2327), whichever layout draws them.
  if (inSpotlightRender() && facts.links.length) {
    const targets = Object.fromEntries(facts.links.map((l) => [l.url, spotlightLinkTarget(l.url)]))
    const url = spotlightSiteLinks() ? SPOTLIGHT_CLICK_PATH : '/api/spotlight/click'
    body = <CountedLinkScope beacon={{ url, space: space.id }} targets={targets}>{body}</CountedLinkScope>
  }

  const rest = restOf(appOrigin ? spotlightSiteGrid(saved) : saved, drop)
  const hasRest = (rest.nodes?.rows ?? rest.rows ?? []).length > 0
  return (
    <>
      {body}
      {hasRest && (
        <div className="mx-auto mt-8 max-w-xl px-5 pb-12">
          <SpaceProfileModules space={toProfileContext(space)} grid={rest} />
        </div>
      )}
    </>
  )
}
