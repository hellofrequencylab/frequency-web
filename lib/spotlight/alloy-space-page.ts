import type { Space } from '@/lib/spaces/types'
import { linkDoorStyle, mainLink, type DoorStyle } from '@/lib/spotlight/door-style'
import { mayWearTheme, readSiteStyle } from '@/lib/theme/site-style'
import { alloyMetal, type AlloyMetalId } from '@/lib/theme/alloy'
import type { SpaceSpotlightFacts } from '@/lib/spotlight/space-kit-page'

// THE ALLOY SPOTLIGHT CONTENT (LIVE-4291). Alloy is the generic, public twin of a private forge theme: the same six
// link-in-bio looks, drawn only from the Space's own parts. The owner's Links are the doors (each in its own style, else
// a card), the Button (or the link marked main) is the main call, and with no links the doors open the Space's website
// and contact page. No logo means a lettered plate, never a borrowed mark; no sample dates, prices or products are drawn.

export interface AlloySpotlightDoor { title: string; meta: string; href: string; style: DoorStyle }

export interface AlloySpotlightContent {
  name: string
  line: string | null
  /** The Space's own logo; null draws a plate with the name's first letter. */
  mark: string | null
  /** The cover photo for the Story look; null draws no photo. */
  cover: string | null
  main: { label: string; href: string }
  doors: AlloySpotlightDoor[]
  mode: 'night' | 'day'
  metal: AlloyMetalId
}

const host = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '')

/** The Alloy Spotlight for this Space, or null when the Space does not wear (or may not wear) the theme. */
export function alloySpacePage(
  space: Pick<Space, 'slug' | 'name' | 'brandName' | 'brandLogoUrl' | 'coverImageUrl' | 'preferences'>,
  facts: SpaceSpotlightFacts,
  siteUrl: string,
): AlloySpotlightContent | null {
  const style = readSiteStyle(space.preferences)
  if (style.theme !== 'alloy' || !mayWearTheme('alloy', space.slug)) return null
  const base = `${facts.appOrigin ?? ''}/spaces/${space.slug}`
  const main = facts.button ? null : mainLink(facts.links, facts.linkStyle)
  const onSite = !siteUrl.includes('/spaces/')
  const doors: AlloySpotlightDoor[] = facts.links.length
    ? facts.links.filter((l) => l !== main).map((l) => ({ title: l.label, meta: host(l.url), href: l.url, style: linkDoorStyle(l, facts.linkStyle) ?? 'card' }))
    : [
      { title: 'About us', meta: 'Who makes it and how', href: onSite ? `${siteUrl.replace(/\/$/, '')}/about` : siteUrl, style: 'card' },
      { title: 'Ask a question', meta: 'A person answers', href: `${base}/contact`, style: 'card' },
    ]
  return {
    name: space.brandName?.trim() || space.name,
    line: facts.tagline,
    mark: space.brandLogoUrl ?? null,
    cover: space.coverImageUrl ?? null,
    main: facts.button ?? (main ? { label: main.label, href: main.url } : { label: 'Visit the shop', href: siteUrl }),
    doors,
    mode: style.dials?.register === 'day' ? 'day' : 'night',
    metal: alloyMetal(style.dials?.accent),
  }
}
