// THE TRAVEL SITE CHROME, DECIDED (LIVE-3234). PURE: no React, no Next, no Supabase. The design export wraps every page in the
// same header and footer (ui_kits/site/blocks.js TV.page) and decides three things from the page it wraps: the header lies over
// the photo when the page opens on a full-screen hero or a photo page head; the footer points at the letter band when the page
// already carries one, instead of drawing a second form; and the menu lists five pages, with Book a call as the button.

interface Block { type?: unknown; props?: Record<string, unknown> | null }

/** The kit pages the menu leaves out (lib/sites/kits/travel-variants.ts): the single trip, the single note, the gift and alumni
 *  pages, the sign-up page and the wrong-turn page are reached from inside the site; Book a call is the header button. */
const OFF_MENU: readonly string[] = ['trip', 'post', 'gift', 'alumni', 'not-found', 'book-a-call', 'join']
const CALL_SLUG = 'book-a-call'

export interface TravelChromeState {
  /** The header lies over the page's opening photo until the reader scrolls. */
  over: boolean
  /** The page carries the letter band, so the footer links to it. */
  letterLink: boolean
}

/** What the chrome reads off the page it wraps. A page with no document (the site's own Contact or Book page) is a plain bar. */
export function travelChromeOf(doc: unknown): TravelChromeState {
  const content = (doc as { content?: unknown } | null | undefined)?.content
  const blocks: Block[] = Array.isArray(content) ? content : []
  const first = blocks[0]
  const variant = typeof first?.props?.variant === 'string' ? first.props.variant : ''
  const photo = typeof first?.props?.image === 'string' && first.props.image.trim() !== ''
  const over =
    (first?.type === 'TravelHero' && (variant === '' || variant === 'full' || variant === 'trip')) ||
    (first?.type === 'TravelPageHead' && variant !== 'plain' && photo)
  return { over, letterLink: blocks.some((b) => b.type === 'TravelLetter') }
}

const lastSegment = (href: string) => href.replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop() ?? ''
/** A page the menu leaves out lights the menu page it belongs under (the export marks Trips on the Trip page, Field notes on a note). */
const UNDER: Record<string, string> = { trip: 'trips', post: 'field-notes' }

/** The header's menu and its button from the site's own menu: Home leaves (the name is the way home), the off-menu kit pages
 *  leave, and the Book a call page, when the site has one, is the button; otherwise the site's own button stands. */
export function travelMenu<L extends { href: string; label: string; current?: boolean }>(links: readonly L[], homeHref: string, cta: { label: string; href: string } | null): { nav: L[]; call: { label: string; href: string } | null } {
  const callPage = links.find((l) => lastSegment(l.href) === CALL_SLUG)
  const here = links.find((l) => l.current === true)
  const under = here ? UNDER[lastSegment(here.href)] : undefined
  const nav = links
    .filter((l) => l.href !== homeHref && !/^home$/i.test(l.label.trim()) && !OFF_MENU.includes(lastSegment(l.href)))
    .map((l) => (under && lastSegment(l.href) === under ? { ...l, current: true } : l))
  return { nav, call: callPage ? { label: callPage.label, href: callPage.href } : cta }
}
