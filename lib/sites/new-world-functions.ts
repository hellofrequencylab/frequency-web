import type { NEW_WORLD_EMAIL_TYPES } from '@/lib/theme/new-world-kit-email'
import { SITE_ALWAYS, siteFunction, siteFunctionsFor, siteSectionFunction, type SiteHas, type SiteTool } from '@/lib/sites/site-functions'

// THE TWELVE NEW WORLD FUNCTIONS (LIVE-2193): each Frequency function as one synced block set, the way the design system's
// Kit Overview draws it (ui_kits/site/record.js FUNCTIONS and ui_kits/products/functions.jsx). One row names all four
// surfaces a function shows up on: the website section(s), the Spotlight door, the Space tab and the email it sends. The
// Spotlight content (lib/spotlight/new-world-kit-content.ts) builds its doors from this list and the kit builder
// (lib/sites/kits/new-world-variants.ts) keeps only the website sections whose function the kit turns on, so the website and
// the Spotlight can no longer drift apart. Each row's tool, needs and website sections come from the theme-neutral map
// every kit reads (lib/sites/site-functions.ts, LIVE-4934); this file adds what is New World's own: the door, the Space tab
// and the email. PURE: no React, no Next, no Supabase.

export type NewWorldTool = SiteTool
/** The rows a function needs the kit to carry before it is offered (record.js drops it when the kit has none). */
export type NewWorldHas = 'events' | 'products' | 'plans' | 'posts' | 'team' | 'groups'
type EmailType = (typeof NEW_WORLD_EMAIL_TYPES)[number]
type Icon = 'calendar' | 'tag' | 'star' | 'briefcase' | 'users' | 'heart' | 'award' | 'mail' | 'eye' | 'pin' | 'message'

interface NewWorldFunction {
  id: string
  tool: NewWorldTool
  label: string
  icon: Icon
  /** The Spotlight door's title, the line under it and where it goes. */
  door: string
  why: string
  href: string
  /** The website sections (block types) that draw this function. */
  site: readonly string[]
  /** The Space page tab it lives on. */
  space: string
  /** The email it sends, or null when it lives on the site and the Space only. */
  email: EmailType | null
}

type Own = Omit<NewWorldFunction, 'tool' | 'site'>
/** A New World row: its own words, plus the tool and the New World sections the neutral map gives the function. */
function nw(own: Own): NewWorldFunction {
  const fn = siteFunction(own.id)
  if (!fn) throw new Error(`No site function ${own.id}`)
  const { id, label, icon, door, why, href, space, email } = own
  return { id, tool: fn.tool, label, icon, door, why, href, site: fn.sections.filter((s) => s.startsWith('NewWorld')), space, email }
}

export const NEW_WORLD_FUNCTIONS: readonly NewWorldFunction[] = [
  nw({ id: 'booking', label: 'Booking and availability', icon: 'calendar', door: 'Book online', why: 'Live open times, an upfront total and instant confirmation', href: '/book', space: 'Book', email: 'confirm' }),
  nw({ id: 'services', label: 'Services and pricing', icon: 'tag', door: 'Services & prices', why: 'Every service shows a price and a length before anyone commits', href: '/services', space: 'Services', email: 'receipt' }),
  nw({ id: 'reviews', label: 'Reviews', icon: 'star', door: 'Read reviews', why: 'Proof near the main button, and an automatic request after each visit', href: '/reviews', space: 'Reviews', email: 'review' }),
  nw({ id: 'posts', label: 'Posts and library', icon: 'briefcase', door: 'Guides & posts', why: 'Guides and stories that answer the questions people search for', href: '/library', space: 'Posts', email: 'post' }),
  nw({ id: 'events', label: "What's Happening", icon: 'calendar', door: "What's happening", why: 'Open nights, workshops and one-offs with RSVP and a reminder', href: '/events', space: "What's Happening", email: 'event' }),
  nw({ id: 'shop', label: 'Shop and products', icon: 'tag', door: 'Shop', why: 'Gift cards, kits and add-ons that sell between visits', href: '/shop', space: 'Shop', email: 'order' }),
  nw({ id: 'circles', label: 'Groups', icon: 'users', door: 'Find your people', why: 'The small rooms where the same faces meet again', href: '/groups', space: 'Groups', email: 'welcome' }),
  nw({ id: 'firstnight', label: 'Your first visit', icon: 'heart', door: 'What a first visit is like', why: 'Who is there, how long, what to bring, who meets you at the door', href: '/about', space: 'About', email: null }),
  nw({ id: 'plans', label: 'Memberships and plans', icon: 'award', door: 'Plans', why: 'Recurring care on a schedule, with member pricing', href: '/plans', space: 'Membership', email: 'member' }),
  nw({ id: 'letter', label: 'Newsletter', icon: 'mail', door: 'Get the letter', why: 'A short note when something opens up or is due', href: '/letter', space: 'Letter', email: 'letter' }),
  nw({ id: 'gallery', label: 'Gallery', icon: 'eye', door: 'See the work', why: 'Real photos of real jobs, before and after', href: '/gallery', space: 'Gallery', email: null }),
  nw({ id: 'team', label: 'Team', icon: 'users', door: 'Meet the team', why: 'Faces and names before anyone opens the door', href: '/team', space: 'Team', email: null }),
  nw({ id: 'locations', label: 'Locations and hours', icon: 'pin', door: 'Find us', why: 'Where, when and how to get there, on every surface', href: '/contact', space: 'Location', email: null }),
  nw({ id: 'forms', label: 'Forms and intake', icon: 'message', door: 'Ask a question', why: 'A short form that reaches a person, with a reply time stated', href: '/contact', space: 'Contact', email: 'inquiry' }),
]

/** Functions every kit gets whatever its tools (record.js). */
export const NEW_WORLD_ALWAYS: readonly string[] = SITE_ALWAYS
/** The rows each New World function needs, from the neutral map. */
export const NEW_WORLD_NEEDS: Readonly<Record<string, NewWorldHas>> = Object.fromEntries(
  NEW_WORLD_FUNCTIONS.flatMap((f) => { const needs = siteFunction(f.id)?.needs; return needs ? [[f.id, needs as NewWorldHas]] : [] }),
)
const NEW_WORLD_HAS: ReadonlySet<SiteHas> = new Set<SiteHas>(['events', 'products', 'plans', 'posts', 'team', 'groups'])

/** The functions a kit turns on: its tools' functions plus the always-on ones, less any whose rows the kit does not carry. */
export function newWorldFunctionsFor(tools: readonly NewWorldTool[], has: (h: NewWorldHas) => boolean): NewWorldFunction[] {
  const on = new Set(siteFunctionsFor(tools, (h) => NEW_WORLD_HAS.has(h) && has(h as NewWorldHas)).map((f) => f.id))
  return NEW_WORLD_FUNCTIONS.filter((f) => on.has(f.id))
}

/** Which function a website section draws, or undefined for a section every kit keeps (hero, numbers, story and the rest). */
export function newWorldSectionFunction(type: string): string | undefined {
  return type.startsWith('NewWorld') ? siteSectionFunction(type) : undefined
}
