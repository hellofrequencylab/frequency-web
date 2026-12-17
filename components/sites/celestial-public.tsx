import { loadMensworkLive } from '@/lib/sites/menswork-data'
import { appOrigin } from '@/lib/sites/host'
import { CELESTIAL_ROOT } from '@/lib/theme/celestial'
import { CT_PAGE_STYLES, ctPageHtml } from './celestial-table-public'
import { CelestialBehaviour } from './celestial-behaviour'

// THE CELESTIAL DESIGN PAGES (public, LIVE-4348). Owner 2026-12-17: "The theme needs to look like the design system", and on the
// card, "Design pages + matched blocks". A Space that wears the public Celestial theme gets the design's own Website template for
// its home page and its next-gathering page (/feast), exactly as the private Celestial Table site draws them (arched invitation,
// the wheel of the year with today's sky, the arched steps, the admit-one ticket, the prints and the photo closer), with every
// client mark taken out: no Celestial Table badge, name, town, program or domain. The Space's own name is the wordmark. Every
// other page stays the editable kit of role blocks, dressed by the public sheet (components/sites/celestial-css.ts).
//
// The private template (components/sites/celestial-table-pages.ts) is read, never changed: NEUTRAL swaps its client words for
// plain ones on a copy, and the markup is re-rooted at the public theme. Each swap names text the template must hold, so a
// re-port that moves a word fails the test (celestial-public.test.ts) instead of leaking a client name.

const PAGE_SLUGS = { home: 'home', feast: 'feast' } as const
export type CelestialPage = keyof typeof PAGE_SLUGS

/** The design page a public Celestial site address maps to, or null (every other page is the block kit). */
export function celestialPageOf(theme: string, pageSlug: string): CelestialPage | null {
  if (theme !== 'celestial') return null
  return pageSlug in PAGE_SLUGS ? (pageSlug as CelestialPage) : null
}

export function celestialMeta(page: CelestialPage, brand: string): { title: string; description: string } {
  return page === 'home'
    ? { title: `${brand} · Come for dinner. Stay for the people.`, description: 'A small table that gathers as the seasons turn: a shared meal, candlelight and the same faces each season.' }
    : { title: `The next feast | ${brand}`, description: 'The next feast at the table: the night, the evening and the questions on the table.' }
}

type CtKit = typeof import('./celestial-table-pages')
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const BADGE = (cls: string) => new RegExp(`<img class="ct-art-parchment "[^>]*celestial-table-badge[^>]*>\\s*<img class="ct-art-night "[^>]*celestial-table-badge[^>]*>${cls}`)
const WORD = '<span class="cel-wordmark">§brand§</span>'

/** Every client word in the template, with its plain stand-in. [part, find, replace]. A find must match in its part. */
const NEUTRAL: [keyof CtKit, string | RegExp, string][] = [
  ['CT_HEADER', /aria-label="The Celestial Table home">[\s\S]*?<\/a>/, `aria-label="§brand§ home">${WORD}</a>`],
  ['CT_HEADER', '<a href="ct:home#host">Host</a>', ''],
  ['CT_HEADER', '<a class="ct-sheet__link" href="ct:home#host">Host</a>', ''],
  ['CT_MINIBAR', '<a href="ct:home#host">Host</a>', ''],
  ['CT_FOOTER', BADGE(''), WORD],
  ['CT_FOOTER', /<div id="host">[\s\S]*?<\/div>/, ''],
  ['CT_FOOTER', /<div><h4>Frequency<\/h4>[\s\S]*?<\/div>/, '<div><h4>Visit</h4><ul><li><a href="ct:contact">Contact</a></li><li><a href="ct:notes">Our page on Frequency</a></li></ul></div>'],
  ['CT_FOOTER', '<h4>The program</h4>', '<h4>The table</h4>'],
  ['CT_FOOTER', /<div class="ct-ftr__legal">[\s\S]*?<\/div>/, '<div class="ct-ftr__legal"><span>§brand§</span><span>Made with Frequency</span></div>'],
  ['CT_HOME', 'A Frequency Program · Encinitas', 'Seasonal gatherings · §brand§'],
  ['CT_HOME', 'In homes and partner restaurants around Encinitas.', 'In homes and partner restaurants nearby.'],
  ['CT_HOME', /<img src="\/sites\/celestial-table\/logos\/celestial-table-badge-open-night\.svg"[^>]*>/, '<span class="cel-wordmark cel-wordmark--lg ct-on-band">§brand§</span>'],
  ['CT_FEAST', /<img src="\/sites\/celestial-table\/logos\/celestial-table-badge-open-night\.svg"[^>]*>/, '<span class="cel-wordmark cel-wordmark--lg ct-on-band">§brand§</span>'],
]

/** A copy of the template with the client words swapped, the Space's name as the wordmark, and the public root. */
export function neutralKit(kit: CtKit, brand: string): CtKit {
  const out: Record<string, unknown> = { ...kit }
  for (const [part, find, replace] of NEUTRAL) {
    const src = out[part] as string
    if (typeof find === 'string' ? !src.includes(find) : !find.test(src)) throw new Error(`Celestial design page: "${String(find)}" is no longer in ${part}`)
    out[part] = typeof find === 'string' ? src.split(find).join(replace) : src.replace(find, replace)
  }
  for (const k of Object.keys(out)) if (typeof out[k] === 'string') out[k] = (out[k] as string).replaceAll('§brand§', esc(brand)).replaceAll('data-house-theme="celestial-table"', 'data-house-theme="celestial"')
  return out as CtKit
}

/** The page's markup: the private renderer on the neutral template, its program doors pointed at this Space. PURE. */
export function celestialPageHtml(kit: CtKit, args: Parameters<typeof ctPageHtml>[1] & { brand: string }): { html: string; season: string } {
  const { html, season } = ctPageHtml(neutralKit(kit, args.brand), args)
  const spaceUrl = `${args.origin}/spaces/${args.slug}`
  return {
    // The host door is the private program's Starter; a public table's host is reached through its own contact page.
    html: html.replaceAll(`${args.origin}/circles/starter/celestial-table`, args.contactHref).replaceAll(`${args.origin}/discover`, spaceUrl),
    season,
  }
}

// The wordmark (the Space's name in the design's display face, where the private site shows its badge) and the frame rules.
const R = CELESTIAL_ROOT
const PUBLIC_PAGE_CSS = `${R}.ct-root{overflow-x:clip}${R} :is(h1,h2,h3,h4,h5,h6){color:inherit}${R} [data-part="row"]>[data-part="date"]:empty{visibility:hidden}`
  + `${R} .cel-wordmark{font-family:var(--cel-font-display);font-weight:600;font-size:1.25rem;line-height:1.05;letter-spacing:-.01em;color:var(--cel-ink);text-align:center;display:inline-block;max-width:14ch}`
  + `${R} .ct-mast__logo .cel-wordmark{font-size:1.15rem}${R} .ct-ftr__brand .cel-wordmark{font-size:1.6rem;margin-bottom:.4rem}`
  // Two link columns (the private footer has three): centred under the brand, never left in a three-column grid.
  + `@media (min-width:720px){${R} .ct-ftr .ct-ftr__top{grid-template-columns:repeat(2,minmax(0,16rem));justify-content:center}${R} .ct-ftr .ct-ftr__brand{grid-column:1/-1}}`
  + `${R} .cel-wordmark--lg{font-size:clamp(1.8rem,4vw,2.6rem);margin-inline:auto;color:var(--cel-on-band)}`

/** The design's stylesheet, re-rooted at the public theme (the private sheet is read, never changed). */
const CELESTIAL_PAGE_STYLES = () => CT_PAGE_STYLES().replaceAll('[data-house-theme="celestial-table"]', R) + PUBLIC_PAGE_CSS

export async function CelestialPublicPage({ space, brand, page, siteBase, contactHref, season, night }: {
  space: { id: string; slug: string }; brand: string; page: CelestialPage; siteBase: string; contactHref: string
  /** The owner's season swatch (null = Gilt: the page keeps the gilt accent; only the next-feast band wears its season) and Day
   *  or Night, from the theme's own dials. */
  season: string | null; night: boolean
}) {
  const kit = await import('./celestial-table-pages')
  const live = await loadMensworkLive(space.id, { events: true, circles: false, journeys: false })
  const { html } = celestialPageHtml(kit, { page, slug: space.slug, siteBase, origin: appOrigin(), contactHref, events: live.events, now: new Date(), brand })
  return <div>
    <link rel="preload" href="/sites/celestial-table/fonts/Fraunces-Variable.woff2" as="font" type="font/woff2" crossOrigin="" />
    <link rel="preload" href="/sites/celestial-table/fonts/Outfit-Variable.woff2" as="font" type="font/woff2" crossOrigin="" />
    <style>{CELESTIAL_PAGE_STYLES()}</style>
    <div className="ct-root" data-house-theme="celestial" data-theme={night ? 'night' : 'parchment'} data-season={season ?? undefined} dangerouslySetInnerHTML={{ __html: html }} />
    <CelestialBehaviour />
  </div>
}
