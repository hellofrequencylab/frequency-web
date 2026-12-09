import type { Space } from '@/lib/spaces/types'
import { linkDoorStyle, mainLink, type DoorStyle } from '@/lib/spotlight/door-style'
import { mayWearTheme, readSiteStyle } from '@/lib/theme/site-style'
import type { SpaceSpotlightFacts } from '@/lib/spotlight/space-kit-page'

// THE CONSCIOUS COPPER ARMORY SPOTLIGHT CONTENT (LIVE-3172). The design's Spotlight kit (ui_kits/spotlight) draws the
// eagle mark, the name in Oswald caps, one line, the copper main button and the doors in one of three styles. A live
// Spotlight carries only the Space's own parts: the owner's Links are the doors (each in its own style, else the kit's
// card), the Button (or the link marked main) is the main call, and with no links the doors open the Space's website and
// contact page. The design's sample dates, prices and the placeholder QR are never drawn.

export interface CopperArmorySpotlightDoor { title: string; meta: string; href: string; style: DoorStyle }

export interface CopperArmorySpotlightContent {
  name: string
  line: string | null
  /** The Space's own logo, else the kit's eagle mark. */
  mark: string
  /** The cover photo for the Story look; null draws no photo. */
  cover: string | null
  /** The portrait for the Profile look; null draws the mark. */
  portrait: string | null
  main: { label: string; href: string }
  doors: CopperArmorySpotlightDoor[]
  mode: 'night' | 'day'
}

const MARK = '/sites/copper-armory/brand/logo-mark.webp'
const host = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '')

/** The Copper Armory Spotlight for this Space, or null when the Space does not wear (or may not wear) the theme. */
export function copperArmorySpacePage(
  space: Pick<Space, 'slug' | 'name' | 'brandName' | 'brandLogoUrl' | 'coverImageUrl' | 'preferences'>,
  facts: SpaceSpotlightFacts,
  siteUrl: string,
): CopperArmorySpotlightContent | null {
  const style = readSiteStyle(space.preferences)
  if (style.theme !== 'copper-armory' || !mayWearTheme('copper-armory', space.slug)) return null
  const base = `${facts.appOrigin ?? ''}/spaces/${space.slug}`
  const main = facts.button ? null : mainLink(facts.links, facts.linkStyle)
  const doors: CopperArmorySpotlightDoor[] = facts.links.length
    ? facts.links.filter((l) => l !== main).map((l) => ({ title: l.label, meta: host(l.url), href: l.url, style: linkDoorStyle(l, facts.linkStyle) ?? 'card' }))
    : [
      // The main button already opens the shop, so the doors open the two pages a stranger asks for next (2026-12-09 pass: the
      // Spotlight drew Shop the Armory twice). On the website the ethos page is its About; without one, the Space page.
      { title: 'Our ethos', meta: 'The forge and the guarantee', href: siteUrl.includes('/spaces/') ? siteUrl : `${siteUrl.replace(/\/$/, '')}/about`, style: 'card' },
      { title: 'Ask a question', meta: 'A person answers', href: `${base}/contact`, style: 'card' },
    ]
  return {
    name: space.brandName?.trim() || space.name,
    line: facts.tagline,
    mark: space.brandLogoUrl ?? MARK,
    cover: space.coverImageUrl ?? null,
    portrait: space.brandLogoUrl ?? null,
    main: facts.button ?? (main ? { label: main.label, href: main.url } : { label: 'Shop the Armory', href: siteUrl }),
    doors,
    mode: style.dials?.register === 'day' ? 'day' : 'night',
  }
}
