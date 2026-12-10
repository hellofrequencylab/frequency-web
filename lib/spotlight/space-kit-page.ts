// A SPACE'S THEMED SPOTLIGHT, THE SHARED OVERLAY. PURE.
// Every theme kit (Services, Designer, Temple, Free Human, Network) builds its Spotlight layouts from a kit profile's
// sample-free words. A Space's own Spotlight lays the Space's facts over that content: its name, tagline, photo, the
// links its owner added as the doors (else the kit's doors, pointed at this Space's own pages and dropped when the
// Space has no such page), and the closing call. The same function feeds the public page and the console preview, so
// the two cannot drift (owner, 2026-11-06: the editor showed one page and the link another).

import { asLinkStyle, safeUrl, type LinkStyle } from '@/lib/entity-blocks/block-content'
import { linkDoorStyle, mainLink, type DoorStyle } from '@/lib/spotlight/door-style'

/** The kit's site paths, as this Space's own pages (app/(main)/spaces/[slug]/(profile)): a door never leads off the Space. */
const SPACE_PAGE: Record<string, string> = {
  '/book': 'book', '/services': 'book', '/reviews': 'reviews', '/events': 'events', '/meetups': 'events', '/gatherings': 'events',
  '/shop': 'shop', '/groups': 'circles', '/plans': 'memberships', '/membership': 'memberships', '/contact': 'contact',
}

/** The fixed site paths some kit layouts link straight to (a Book button, a gift card). On a kit sample they stay the
 *  kit's own site paths; on a Space's Spotlight overlaySpaceOnKit points each at the Space's page (2026-11-30 audit: on
 *  frequencylocal.com/spaces/<slug>/spotlight a bare /book was the root site's 404). */
export const SPOTLIGHT_FIXED_PATHS = ['/book', '/services', '/shop', '/membership'] as const
export type SpotlightPages = Partial<Record<(typeof SPOTLIGHT_FIXED_PATHS)[number], string>>

/** Where a layout's fixed path goes: the Space's page when the content carries one, else the kit's own path. */
export function spotlightPage(content: { pages?: SpotlightPages }, path: (typeof SPOTLIGHT_FIXED_PATHS)[number]): string {
  return content.pages?.[path] ?? path
}

export interface SpaceSpotlightFacts {
  slug: string
  name: string
  tagline: string | null
  /** The Space's town (spaces.city), for the hero's small line. Absent or blank leaves that line empty. */
  place?: string | null
  /** `https://host` on a website host, empty on the app. */
  appOrigin?: string
  /** The owner's Links block, as saved. */
  links: { label: string; url: string; style?: LinkStyle }[]
  /** The Links block's own default style, when the owner set one (LIVE-2486). A link's own style beats it. */
  linkStyle?: LinkStyle
  /** The owner's Button block, when it has a label and a safe address. */
  button: { label: string; href: string } | null
  /** Which of the Space's own pages have something on them right now (getSpaceSectionPresence). A kit door to a page
   *  marked false is dropped, and a Book call with no bookings opens Contact instead, so a stranger never lands on an
   *  empty page. Absent (a kit sample, the console's first paint) keeps every door. */
  has?: SpotlightPresence
}

/** The Space pages a kit door can open that may be empty. Contact always answers. */
export type SpotlightPresence = Partial<Record<'book' | 'events' | 'reviews' | 'circles' | 'memberships', boolean>>

/** The facts a Space's saved Spotlight blocks hold: the Links and the Button. `content` is the grid's bag per block id. */
export function spaceFactsFromGrid(
  base: Pick<SpaceSpotlightFacts, 'slug' | 'name' | 'tagline' | 'appOrigin' | 'place'>,
  content: unknown,
): SpaceSpotlightFacts {
  const bag = (id: string) => (content as Record<string, Record<string, unknown>> | undefined)?.[id]
  const raw = bag('links')?.items
  // A link's own style rides along (LIVE-2454), so a theme can draw the owner's pick for the main button.
  const links = (Array.isArray(raw) ? raw : [])
    .map((it: { label?: unknown; url?: unknown; style?: unknown }) => {
      const style = asLinkStyle(it.style)
      return { label: typeof it.label === 'string' ? it.label : '', url: safeUrl(it.url), ...(style ? { style } : {}) }
    })
    .filter((it): it is { label: string; url: string; style?: LinkStyle } => Boolean(it.url && it.label))
  const btn = bag('button')
  const url = safeUrl(btn?.url)
  const linkStyle = asLinkStyle(bag('links')?.linkStyle)
  return { ...base, links, ...(linkStyle && linkStyle !== 'main' ? { linkStyle } : {}), button: typeof btn?.label === 'string' && btn.label && url ? { label: btn.label, href: url } : null }
}

interface KitDoor { title: string; meta: string; href: string; style?: DoorStyle }
interface KitContentShape {
  /** Most kits open on a hero; its words are the kit's own (an instruction or a sample business), never the Space's. */
  hero?: { eyebrow: string; title: string; em: string; body?: string }
  name: string
  descriptor: string
  cta: { label: string; href: string }
  doors: KitDoor[]
  featured: { eyebrow: string; title: string; meta: string; cta: string; href: string }
  pages?: SpotlightPages
}

/** Where a kit path lives on this Space, or null when the Space has no such page. */
function spacePage(facts: SpaceSpotlightFacts, href: string): string | null {
  const page = SPACE_PAGE[href]
  if (!page || facts.has?.[page as keyof SpotlightPresence] === false) return null
  return `${facts.appOrigin ?? ''}/spaces/${facts.slug}/${page}`
}

/** The kit's Book call when the Space takes no bookings: the Contact page, in plain words (2026-12-09 theme pass: Jack's
 *  "Book a session" opened an empty Book page). */
const ASK = { label: 'Get in touch', path: '/contact' } as const

/** The host and path of a link, for a door's second line. */
function linkMeta(url: string): string {
  try {
    const u = new URL(url)
    return `${u.hostname.replace(/^www\./, '')}${u.pathname === '/' ? '' : u.pathname}`
  } catch {
    return url
  }
}

/** The longest line the hero sets as its big title; a longer one goes in the hero's body under the Space's name. */
const HERO_TITLE_MAX = 48

/** The hero in the Space's own words (LIVE-3343): its line as the title (or its name, with a long line beneath), its town
 *  as the small line, and none of the kit's words. A live Spotlight with no links showed every stranger the kit's
 *  template hero ("Your street · Your City", "Say what happens here and who it is for.") or a kit's sample business
 *  ("Good work, done right."). PURE. */
export function spaceHero<H extends { eyebrow: string; title: string; em: string; body?: string }>(hero: H, facts: Pick<SpaceSpotlightFacts, 'name' | 'tagline' | 'place'>): H {
  const line = (facts.tagline ?? '').replace(/\s+/g, ' ').trim()
  const short = line.length > 0 && line.length <= HERO_TITLE_MAX
  return {
    ...hero,
    eyebrow: (facts.place ?? '').trim(),
    title: short ? line : facts.name,
    em: '',
    ...('body' in hero ? { body: short ? '' : line } : {}),
  }
}

/** Lay a Space's facts over a kit's sample-free content. The kit keeps its colour, type and layout; only words and
 *  addresses change. Generic over each kit's own content type, which all carry these five fields. */
export function overlaySpaceOnKit<C extends KitContentShape>(content: C, facts: SpaceSpotlightFacts): C {
  // The main button: the Button block, else the link the owner marked main, else the first link not drawn as a text link
  // or a card (LIVE-2487). The link that is the button is not drawn again as a door.
  const main = facts.button ? null : mainLink(facts.links, facts.linkStyle)
  const own = facts.links.flatMap((l, i) => {
    if (l === main) return []
    const style = linkDoorStyle(l, facts.linkStyle)
    return [{ ...(content.doors[0] ?? {}), id: `link-${i}`, title: l.label, meta: linkMeta(l.url), href: l.url, ...(style ? { style } : {}) }]
  })
  const seen = new Set<string>()
  const kitDoors = content.doors.flatMap((d) => {
    const href = spacePage(facts, d.href)
    if (!href || seen.has(href)) return []
    seen.add(href)
    return [{ ...d, href }]
  })
  const doors = (own.length || facts.links.length ? own : kitDoors) as C['doors']
  const home = `${facts.appOrigin ?? ''}/spaces/${facts.slug}`
  const contact = spacePage(facts, ASK.path) ?? home
  // No bookings: the kit's Book call and its featured booking card open Contact, in words that say so.
  const noBook = facts.has?.book === false
  const kitCta = noBook && SPACE_PAGE[content.cta.href] === 'book'
    ? { label: ASK.label, href: contact }
    : { label: content.cta.label, href: spacePage(facts, content.cta.href) ?? home }
  const cta = facts.button ?? (main ? { label: main.label, href: main.url } : kitCta)
  const featured = noBook && SPACE_PAGE[content.featured.href] === 'book'
    ? { eyebrow: ASK.label, title: 'Ask a question', meta: 'A person answers', cta: 'Send a message', href: contact }
    : { ...content.featured, href: spacePage(facts, content.featured.href) ?? home }
  return {
    ...content,
    ...(content.hero ? { hero: spaceHero(content.hero, facts) } : {}),
    name: facts.name,
    descriptor: facts.tagline ?? '',
    cta,
    doors,
    // A featured card that has no page on this Space would lead nowhere: it points at the Space itself.
    featured,
    // The layouts' fixed buttons, pointed at this Space (its page for that tool, else its home), never the root site.
    pages: Object.fromEntries(
      SPOTLIGHT_FIXED_PATHS.map((path) => [path, spacePage(facts, path) ?? (noBook && SPACE_PAGE[path] === 'book' ? contact : home)]),
    ) as SpotlightPages,
  }
}
