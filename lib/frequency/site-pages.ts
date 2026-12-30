// THE PUBLIC SITE'S PAGE TABLE (templates/website/README.md "Page state attributes", fx.js MOODS).
// Status lives in docs/BUILD-BACKLOG.json; this file is data.
//
// Every marketing page sets four things on the kit root: its side (People or Spaces, and whether it is
// locked), its mood (the page name, `data-mood`), its energy (`data-energy-page`: still / flow / charge)
// and three hues (`--fq-m1..3`). fx.js read them from a table keyed by file name; here the table is keyed
// by route, so the server renders the right attributes in the first paint and nothing flashes.
//
// A page that is not in the table gets DEFAULT_PAGE. A page lane adds its row here (first paint), or
// renders <SitePage …/> in its body to override after hydration.

import { ROUTES, type Side } from '@/lib/frequency/site-nav'

export type Energy = 'still' | 'flow' | 'charge'

/**
 * Which of the two site themes a page's BODY wears (guidelines/site-themes.md, ADR-1740). The header and
 * the footer are Stage on every page; only <main> changes.
 *
 *   stage    dark, the design's marketing pages: sell the feeling (Home, People, Spaces, Pricing, …).
 *   commons  light (Thermal at night), where doing and reading happen: listings and the town calendar
 *            (/discover), public detail pages (app/(public)), legal and utility pages. The site-themes
 *            rule: never put long reading on Stage.
 *
 * Each layout passes its family's default to <SiteShell surface>; a row here (or <SitePage surface>)
 * overrides it for one route. Rendered as `data-surface` on the kit root, so a body's CSS can follow it.
 */
export type Surface = 'stage' | 'commons'

/** The hue keys fx.js uses: violet, magenta, aqua, sun, UV cyan, UV lime, and the side colour. */
export type Hue = 'v' | 'm' | 'a' | 's' | 'c' | 'l' | 'side'

const HUE_VAR: Record<Hue, string> = {
  v: 'var(--fq-x-sky-neon)',
  m: 'var(--fq-x-magenta-neon)',
  a: 'var(--fq-x-aqua-neon)',
  s: 'var(--fq-x-sun-neon)',
  c: 'var(--fq-uv-cyan)',
  l: 'var(--fq-uv-lime)',
  side: 'var(--fq-side)',
}

/** The header's primary action: the side pair (p-only / e-only), none, or a page's own. */
type HeaderCta = 'side' | 'none' | { href: string; label: string }

export interface SitePageState {
  /** `data-mood`, the page's name in fx.js. */
  mood: string
  energy: Energy
  hues: [Hue, Hue, Hue]
  side: Side
  /** A locked page keeps its side (body[data-lock]); only Home toggles and remembers it. */
  locked: boolean
  /** 1 = Pricing (fewer, fainter orbs), 2 = Help (orbs in the hero only). */
  quiet?: 1 | 2
  cta?: HeaderCta
  /** The body's theme. Unset: the layout's default (SiteShell `surface`). */
  surface?: Surface
  /**
   * The body's theme on the routes BELOW this row (a section's inner pages), when it differs from the
   * row's own. Help: the front page is Stage (Help.html), its topics, articles and What's new are long
   * reading, so Commons.
   */
  innerSurface?: Surface
}

export const DEFAULT_PAGE: SitePageState = { mood: 'page', energy: 'flow', hues: ['v', 'a', 'c'], side: 'p', locked: true }

/** The operator door (lib/site.ts OPERATOR_CTA_HREF, owner 2026-10-22): signed out it opens the builder that needs
 *  no account. Spelled here, not imported, so the header's page table stays free of lib/site's nav registry;
 *  lib/frequency/site-pages.test.ts holds the two equal. */
export const OPERATOR_DOOR = '/spaces/new'

/** The header's action on a page written for a business (SCAN-1622). The side default is "Get started" -> /join, and
 *  /join is the member beta sign-up only since LIVE-3662, so a coach who pressed it on /pricing or a theme page
 *  landed on "Find circles and events near you" with no way to a Space. */
const OPERATOR_HEADER: HeaderCta = { href: OPERATOR_DOOR, label: 'Open your Space' }

/** The Spaces wing (LIVE-4956). website-strategy.md: "Two wings, never mixed": every page serves People or Spaces, and a
 *  Spaces page wears the sun side colour and the Spaces mood (Spaces.html: flow, sun / magenta / violet hues). Business
 *  pages that fell through to DEFAULT_PAGE wore the People aqua, so a coach comparing tools or opening a builder read
 *  as a member page. */
const SPACES_WING: SitePageState = { mood: 'spaces', energy: 'flow', hues: ['s', 'm', 'v'], side: 'e', locked: true }

/** A page whose body IS the action (a builder, the walkthrough booking): no header button pulling the other way. Every
 *  one of them builds or books for a host, so they sit on the Spaces wing. */
const ACTION_PAGE: SitePageState = { ...SPACES_WING, cta: 'none' }

/** The README's table, by route. The Features row joins when its route does. */
export const SITE_PAGES: Record<string, SitePageState> = {
  // Home opens on the Host side (owner 2026-12-02: creators and hosts first); a stored choice still wins.
  [ROUTES.home]: { mood: 'home', energy: 'charge', hues: ['a', 'v', 'm'], side: 'e', locked: false },
  [ROUTES.people]: { mood: 'people', energy: 'flow', hues: ['a', 'v', 'c'], side: 'p', locked: true },
  // The design's Spaces header sent its CTA to Join.html#spaces; an operator door opens the wizard now (LIVE-1969).
  [ROUTES.spaces]: {
    mood: 'spaces',
    energy: 'flow',
    hues: ['s', 'm', 'v'],
    side: 'e',
    locked: true,
    cta: { href: OPERATOR_DOOR, label: 'Open your Space' },
  },
  // Features: flow, violet / aqua / sun. Each half sets its own side colour (People aqua, Spaces sun).
  ...(ROUTES.features
    ? { [ROUTES.features]: { mood: 'features', energy: 'flow', hues: ['v', 'a', 's'], side: 'p', locked: true } satisfies SitePageState }
    : {}),
  [ROUTES.pricing]: { mood: 'pricing', energy: 'still', hues: ['s', 'v', 'a'], side: 'e', locked: true, quiet: 1, cta: OPERATOR_HEADER },
  // Business pages carry the operator door in the header (SCAN-1622). A niche door's own <SitePage cta> still wins.
  // /for and /vs move onto the Spaces wing below (LIVE-4956); /themes keeps the default look, its kit pages paint their own.
  '/for': { ...DEFAULT_PAGE, cta: OPERATOR_HEADER },
  '/themes': { ...DEFAULT_PAGE, cta: OPERATOR_HEADER },
  '/vs': { ...DEFAULT_PAGE, cta: OPERATOR_HEADER },
  // Creator Lab and Launch School teach hosts to run a business: the Spaces wing too (LIVE-4956).
  '/courses': SPACES_WING,
  '/launch-school': SPACES_WING,
  // The builders and the walkthrough booking: the page is the action (SCAN-1622).
  [ROUTES.createSpace]: ACTION_PAGE,
  [ROUTES.launchBusiness]: ACTION_PAGE,
  '/tools': ACTION_PAGE,
  '/tools/mindmap': ACTION_PAGE,
  '/tools/qr': ACTION_PAGE,
  '/free-spotlight': ACTION_PAGE,
  '/launch-your-website': ACTION_PAGE,
  '/post-your-event': ACTION_PAGE,
  '/start-a-series': ACTION_PAGE,
  '/email-marketing': ACTION_PAGE,
  '/walkthrough': ACTION_PAGE,
  '/stories': { mood: 'stories', energy: 'flow', hues: ['c', 's', 'v'], side: 'p', locked: true },
  // Join is the one page besides Home that is not locked: its Looking / Hosting switch is the side
  // switch (`data-set`), as Join.html runs it, and it reads `#people` / `#spaces` on arrival. Its
  // header carries no primary action, as in the reference: the page IS the action.
  [ROUTES.join]: { mood: 'join', energy: 'flow', hues: ['side', 'm', 'v'], side: 'p', locked: false, cta: 'none' },
  // Help: orbs in the hero only, and the header's action is Get started (Help.html). The front page is
  // the dark Stage Help.html draws; a topic, an article and What's new are reading, so Commons (owner,
  // 2026-10-14: "light for articles").
  [ROUTES.help]: {
    mood: 'help',
    energy: 'still',
    hues: ['v', 'a', 'v'],
    side: 'p',
    locked: true,
    quiet: 2,
    cta: { href: ROUTES.join, label: 'Get started' },
    surface: 'stage',
    innerSurface: 'commons',
  },
}

/** The for-your-type doors and the comparisons wear the Spaces wing and keep their Open your Space header (LIVE-4956). */
const SPACES_WING_DOORS = ['/for', '/vs'] as const
for (const route of SPACES_WING_DOORS) SITE_PAGES[route] = { ...SITE_PAGES[route], ...SPACES_WING, cta: SITE_PAGES[route].cta }

/** The row for a pathname: exact, then the longest matching section prefix, then the default. */
export function resolveSitePage(pathname: string | null | undefined): SitePageState {
  const path = (pathname || '/').replace(/\/+$/, '') || '/'
  if (SITE_PAGES[path]) return SITE_PAGES[path]
  let best: string | null = null
  for (const route of Object.keys(SITE_PAGES)) {
    if (route !== '/' && path.startsWith(`${route}/`) && (!best || route.length > best.length)) best = route
  }
  if (!best) return DEFAULT_PAGE
  const row = SITE_PAGES[best]
  return row.innerSurface ? { ...row, surface: row.innerSurface } : row
}

/** The kit root's mood custom properties (`--fq-m1..3`), as a React style object. */
export function moodStyle(state: Pick<SitePageState, 'hues'>): Record<string, string> {
  return { '--fq-m1': HUE_VAR[state.hues[0]], '--fq-m2': HUE_VAR[state.hues[1]], '--fq-m3': HUE_VAR[state.hues[2]] }
}
