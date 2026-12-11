import { mayWearTheme } from '@/lib/theme/site-style'
import { loadMensworkLive, type MwCircle, type MwEvent } from '@/lib/sites/menswork-data'
import { appOrigin } from '@/lib/sites/host'
import { HOME_TZ } from '@/lib/time/home-zone'
import { HOF_TOKENS_CSS } from '@/lib/theme/hearts-on-fire-tokens-css'
import { HOF_KIT_CSS } from './hearts-on-fire-kit-css'
import { HofBehaviour } from './hearts-on-fire-behaviour'
import { ContactFormBlock, type ContactFormBlockProps } from '@/components/spaces/contact-form-block'
import { HOF_FACES } from './hearts-on-fire-faces'

// THE PUBLIC HEARTS ON FIRE SITE. SitePage hands a page here when the Space wears the private `hearts-on-fire` theme and
// may (mayWearTheme), and the address is one of the six kit pages. The pages are the export's own screens, drawn by the
// export's React code and saved line for line (hearts-on-fire-pages.ts, ported by scripts/hof-port-pages.mjs). This file
// picks today's module (the strip and Home's "This season"), resolves each `hof:<door>` link to a real address, fills the
// next-night slots and the Circles list from the live Space, and adds the states the export's React keeps (the PULSE
// beats, the Year's season ring) as templates its small island swaps in. Nothing invented is published: no sample circle,
// member, date or time (owner 2026-12-10).

const PAGE_SLUGS = ['home', 'program', 'the-year', 'circles', 'desert-retreat', 'about'] as const
export type HofPage = (typeof PAGE_SLUGS)[number]

const TITLES: Record<HofPage, { title: string; description: string }> = {
  home: { title: 'Hearts on Fire · A year of men’s work, one circle at a time', description: 'Small circles of men who follow the seasons together and gather once a year in the desert. Come to one night first.' },
  program: { title: 'How it works | Hearts on Fire', description: 'Four parts: small circles, one meeting framework, a year-long curriculum and an opening course every member completes.' },
  'the-year': { title: 'The year | Hearts on Fire', description: 'Twelve modules across four seasons. Every circle is on the same theme at the same time.' },
  circles: { title: 'Circles | Hearts on Fire', description: 'Find your circle. Six to twelve men, in person. Ask to sit in on one Circle Night.' },
  'desert-retreat': { title: 'Desert Retreat | Hearts on Fire', description: 'The Fall gathering. Every circle, one fire, three nights.' },
  about: { title: 'About | Hearts on Fire', description: 'A year-round men’s work program built to grow by adding circles, hosted by Daniel Tyack.' },
}

/** The kit page a site address maps to, or null when this Space or address is not the Hearts on Fire kit. */
export function hofPageOf(theme: string, slug: string, pageSlug: string): HofPage | null {
  if (theme !== 'hearts-on-fire' || !mayWearTheme('hearts-on-fire', slug)) return null
  return (PAGE_SLUGS as readonly string[]).includes(pageSlug) ? (pageSlug as HofPage) : null
}

export function hofMeta(page: HofPage): { title: string; description: string } {
  return TITLES[page]
}

// The twelve modules start on the sign edges, the seasons on the solstices and equinoxes (the export's Shell.jsx MODULES).
const MODULE_STARTS: readonly [string, string, 'winter' | 'spring' | 'summer' | 'fall'][] = [
  ['01-19', 'aquarius', 'winter'], ['02-18', 'pisces', 'winter'], ['03-20', 'aries', 'spring'], ['04-20', 'taurus', 'spring'], ['05-20', 'gemini', 'spring'],
  ['06-21', 'cancer', 'summer'], ['07-22', 'leo', 'summer'], ['08-23', 'virgo', 'summer'], ['09-22', 'libra', 'fall'], ['10-23', 'scorpio', 'fall'],
  ['11-22', 'sagittarius', 'fall'], ['12-21', 'capricorn', 'winter'],
]
/** Today's module and season, on the Pacific calendar (the program's own). */
export function hofModuleFor(now: Date): { module: string; season: 'winter' | 'spring' | 'summer' | 'fall' } {
  const md = new Intl.DateTimeFormat('en-CA', { timeZone: HOME_TZ, month: '2-digit', day: '2-digit' }).format(now)
  let cur: (typeof MODULE_STARTS)[number] = MODULE_STARTS[MODULE_STARTS.length - 1]
  for (const m of MODULE_STARTS) if (md >= m[0]) cur = m
  return { module: cur[1], season: cur[2] }
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
// Stored starts are the wall clock written as UTC parts (lib/time/zone.ts), so they are read back in UTC.
const SHORT = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })
const LONG = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' })
const CIRCLES_SHOWN = 8

/** The slot's words: the live next event's date (never its time), else the export's own words. */
const fillSlot = (html: string, slot: string, words: string | null) =>
  words ? html.replace(new RegExp(`(<span data-hof-slot="${slot}"[^>]*>)[^<]*(</span>)`, 'g'), `$1${esc(words)}$2`) : html

/** The export's circle row and card, drawn around placeholders by the port, filled with the Space's live Circles. */
function fillCircles(main: string, circles: MwCircle[], origin: string): string {
  const row = main.match(/<button data-hof-var="circle-row"[\s\S]*?<\/button>/)?.[0]
  const card = main.match(/<div data-hof-var="circle-card"[\s\S]*?(?=<\/section>)/)?.[0]
  if (!row || !card) return main
  const section = main.match(/<section[^>]*>(?:(?!<section)[\s\S])*?data-hof-var="circle-row"[\s\S]*?<\/section>/)?.[0]
  if (!circles.length) return section ? main.replace(section, '') : main
  const area = (c: MwCircle) => esc(c.neighborhood?.trim() || 'North County')
  const href = (c: MwCircle) => `${origin}/circles/${esc(c.slug)}`
  const rows = circles.map((c, i) => row
    .replace('<button data-hof-var="circle-row"', `<a href="${href(c)}"`).replace(/<\/button>$/, '</a>')
    .replace('§name§', esc(c.name)).replace('§area§', area(c))
    // The export marks the selected row (raised ground, a teal chevron); the first, the card's, wears it.
    .replace(i === 0 ? /$^/ : /background: var\(--hf-surface-raised\)/, 'background: var(--hf-surface-card)')
    .replace(i === 0 ? /$^/ : /opacity: 1;/, 'opacity: 0;')).join('')
  const first = circles[0]
  const note = (first.about ?? '').replace(/\s+/g, ' ').trim()
  const short = note.length > 200 ? `${note.slice(0, note.lastIndexOf(' ', 197))}…` : note
  let filled = card.replace('§name§', esc(first.name)).replace('§note§', esc(short)).replaceAll('hof:visit', href(first))
  // The card names its host. The export's portrait is Daniel's own photo, so it stays only beside his name.
  if (first.host && first.host !== 'Daniel Tyack') filled = filled.replace('Daniel Tyack</span>', `${esc(first.host)}</span>`).replace(/<span[^>]*><img[^>]*daniel-tyack\.jpg[^>]*><\/span>/, '')
  const list = main.match(/<button data-hof-var="circle-row"[\s\S]*?<\/button>/)![0]
  return main.replace(list, rows).replace(card, filled)
}

type HofKit = typeof import('./hearts-on-fire-pages')

/** The doors every page shares: a `hof:<door>` link to its real address. */
function hofResolver({ slug, siteBase, origin, contactHref }: { slug: string; siteBase: string; origin: string; contactHref: string }) {
  const at = (p: string) => (p === 'home' ? siteBase || '/' : `${siteBase}/${p}`)
  const spaceUrl = `${origin}/spaces/${slug}`
  const doors: Record<string, string> = {
    home: at('home'), program: at('program'), 'the-year': at('the-year'), circles: at('circles'), 'desert-retreat': at('desert-retreat'), about: at('about'),
    calendar: `${spaceUrl}/calendar`, space: spaceUrl, contact: contactHref, rsvp: `${spaceUrl}/events`, visit: at('circles'),
  }
  return (html: string) => html.replace(/href="hof:([a-z-]+)"/g, (_, d: string) => `href="${esc(doors[d] ?? doors.home)}"`)
}

/** The page's markup, from the saved export screens and the live Space. PURE (no fetch), so a script can draw it too. */
export function hofPageHtml(kit: HofKit, { page, slug, siteBase, origin, contactHref, events, circles, now }: {
  page: HofPage; slug: string; siteBase: string; origin: string; contactHref: string; events: MwEvent[]; circles: MwCircle[]; now: Date
}): { html: string; season: string } {
  const { module, season } = hofModuleFor(now)
  const next: MwEvent | undefined = events.slice().sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0]
  const resolve = hofResolver({ slug, siteBase, origin, contactHref })
  const mod = module as (typeof kit.HOF_SIGNS)[number]

  let main = kit.HOF_PAGES[page].html
  if (page === 'home') main = main.replace('<!--hof:season-->', fillSlot(kit.HOF_SEASON[mod], 'next-day', next ? SHORT.format(new Date(next.startsAt)) : null))
  if (page === 'program') {
    // The export opens on Lead; the other four beats ride along for the island.
    main = main.replace('<!--hof:beat-->', `${kit.HOF_BEAT[2]}${kit.HOF_BEAT.map((b, i) => `<template data-hof-state="beat-${i}">${b}</template>`).join('')}`)
  }
  if (page === 'the-year') {
    main = main.replace('<!--hof:year-->', `${kit.HOF_YEAR.winter}${(['winter', 'spring', 'summer', 'fall'] as const).map((s) => `<template data-hof-state="year-${s}">${kit.HOF_YEAR[s]}</template>`).join('')}`)
  }
  if (page === 'circles') main = fillCircles(main, circles.filter((c) => c.status !== 'archived').slice(0, CIRCLES_SHOWN), origin)

  const header = resolve(kit.HOF_HEADER[page])
  const strip = fillSlot(resolve(kit.HOF_STRIP[mod]), 'next-night', next ? LONG.format(new Date(next.startsAt)).replace(',', '') : null)
  return { html: `${kit.HOF_FRAME}${header}${strip}${resolve(main)}${resolve(kit.HOF_FOOTER)}</div>`, season }
}

/** Everything the page needs in one stylesheet: the export's faces, tokens, element sheet and the frame rules. */
export const HOF_PAGE_STYLES = () => `${HOF_FACES}${HOF_TOKENS_CSS}${HOF_KIT_CSS}${HOF_PAGE_CSS}`

export async function HofPublicPage({ space, page, siteBase, contactHref }: { space: { id: string; slug: string }; page: HofPage; siteBase: string; contactHref: string }) {
  const kit = await import('./hearts-on-fire-pages')
  const live = await loadMensworkLive(space.id, { events: true, circles: page === 'circles', journeys: false })
  const { html, season } = hofPageHtml(kit, { page, slug: space.slug, siteBase, origin: appOrigin(), contactHref, events: live.events, circles: live.circles, now: new Date() })
  return <div>
    <link rel="preload" href="/sites/hearts-on-fire/fonts/SofiaSansExtraCondensed-600-800.woff2" as="font" type="font/woff2" crossOrigin="" />
    <link rel="preload" href="/sites/hearts-on-fire/fonts/Barlow-400.woff2" as="font" type="font/woff2" crossOrigin="" />
    <style>{HOF_PAGE_STYLES()}</style>
    <div className="hof-page" data-house-theme="hearts-on-fire" data-season={page === 'the-year' ? 'winter' : season} data-season-now={season} dangerouslySetInnerHTML={{ __html: html }} />
    <HofBehaviour />
  </div>
}

/** The words the Contact page leads with: the Space's own Contact form block (eyebrow, heading, intro), else the export's. */
export interface HofContactWords { eyebrow: string | null; title: string | null; body: string[]; form: Omit<ContactFormBlockProps, 'eyebrow' | 'title' | 'body' | 'variant'> }

/** THE CONTACT PAGE (LIVE-3505). The export draws no contact screen (its "Message on Frequency" door), so the site's Contact
 *  page wears the export's own frame, header, module strip and footer, with the export's About-page heading and the
 *  Space's live contact form in the kit's card. Before, /contact drew the old house site in another theme entirely. */
export async function HofContactPage({ space, siteBase, words }: { space: { id: string; slug: string }; siteBase: string; words: HofContactWords }) {
  const kit = await import('./hearts-on-fire-pages')
  const live = await loadMensworkLive(space.id, { events: true, circles: false, journeys: false }).catch(() => null)
  const now = new Date()
  const { module, season } = hofModuleFor(now)
  const mod = module as (typeof kit.HOF_SIGNS)[number]
  const origin = appOrigin()
  const resolve = hofResolver({ slug: space.slug, siteBase, origin, contactHref: `${siteBase}/contact` })
  const next = (live?.events ?? []).slice().sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0]
  // No tab is current on Contact: the About header with its underline lifted.
  const ACTIVE = 'border-bottom: 2px solid var(--hf-fill-primary); font: var(--hf-type-label); letter-spacing: var(--hf-tracking-label); text-transform: uppercase; color: var(--hf-text-primary);'
  const header = resolve(kit.HOF_HEADER.about.replace(ACTIVE, ACTIVE.replace('var(--hf-fill-primary)', 'transparent').replace('var(--hf-text-primary)', 'var(--hf-text-muted)')))
  const strip = fillSlot(resolve(kit.HOF_STRIP[mod]), 'next-night', next ? LONG.format(new Date(next.startsAt)).replace(',', '') : null)
  const eyebrow = words.eyebrow?.trim() || 'Ask a question'
  const title = words.title?.trim() || 'Talk to a host'
  const body = words.body.length ? words.body : ['Ask anything before you come. A host writes back by email.']
  return <div>
    <link rel="preload" href="/sites/hearts-on-fire/fonts/SofiaSansExtraCondensed-600-800.woff2" as="font" type="font/woff2" crossOrigin="" />
    <link rel="preload" href="/sites/hearts-on-fire/fonts/Barlow-400.woff2" as="font" type="font/woff2" crossOrigin="" />
    <style>{`${HOF_PAGE_STYLES()}${HOF_CONTACT_CSS}`}</style>
    <div className="hof-page" data-house-theme="hearts-on-fire" data-season={season} data-season-now={season}>
      <div style={{ minHeight: '100vh', background: 'var(--hf-depth-page,var(--hf-bg-page))', color: 'var(--hf-text-primary)', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: `${header}${strip}` }} />
        <main style={{ flex: '1 1 0%', width: '100%', maxWidth: 1200, margin: '0 auto', padding: '56px 48px 96px', boxSizing: 'border-box' }} data-hof-m="pad">
          <section style={{ display: 'grid', gridTemplateColumns: 'minmax(0,6fr) minmax(0,5fr)', gap: 48, alignItems: 'start' }} data-hof-m="stack gap">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 10, font: 'var(--hf-type-label-s)', letterSpacing: 'var(--hf-tracking-label)', textTransform: 'uppercase', color: 'var(--hf-text-muted)' }}>
                <span style={{ width: 18, height: 12, background: 'var(--hf-hof-teal)', clipPath: 'polygon(0px 0px, calc(100% - 3.47px) 0px, 100% 50%, calc(100% - 3.47px) 100%, 0px 100%, 3.47px 50%)', flex: '0 0 auto' }} />{eyebrow}
              </span>
              <h1 style={{ margin: 0, font: 'var(--hf-type-display-l)', textTransform: 'uppercase', letterSpacing: 'var(--hf-tracking-display)', textWrap: 'balance' }}>{title}</h1>
              {body.map((p, i) => <p key={i} style={{ margin: 0, font: 'var(--hf-type-body-l)', color: 'var(--hf-text-secondary)', maxWidth: '58ch' }}>{p}</p>)}
            </div>
            <div className="hof-contact"><ContactFormBlock {...words.form} variant="house" /></div>
          </section>
        </main>
        <div style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: resolve(kit.HOF_FOOTER) }} />
      </div>
    </div>
    <HofBehaviour />
  </div>
}

// The live form in the kit's dress: the card is the export's raised panel with its chamfer, the fields its hairline boxes,
// the button its teal fill with the charcoal label. Scoped to the Contact page's form only.
const HOF_CONTACT_CSS = (() => {
  const F = '[data-house-theme="hearts-on-fire"] .hof-contact'
  return `${F} .hs-card{position:relative;padding:32px;background:var(--hf-depth-card,var(--hf-surface-card));border:1px solid var(--hf-border-hairline);clip-path:polygon(0 0,calc(100% - 24px) 0,100% 41.57px,100% 100%,0 100%);color:var(--hf-text-primary)}`
    + `${F} label,${F} label span{font:var(--hf-type-label-s)!important;letter-spacing:var(--hf-tracking-label);text-transform:uppercase;color:var(--hf-text-muted)!important}`
    + `${F} input:not([type=checkbox]),${F} textarea{width:100%;box-sizing:border-box;margin-top:8px;padding:12px 14px;background:var(--hf-depth-raised,var(--hf-surface-raised))!important;border:1px solid var(--hf-border-hairline)!important;border-radius:0!important;color:var(--hf-text-primary)!important;font:var(--hf-type-body)!important;box-shadow:none!important}`
    + `${F} input:not([type=checkbox]):focus,${F} textarea:focus{outline:2px solid var(--hf-hof-teal);outline-offset:1px;border-color:var(--hf-hof-teal)!important}`
    + `${F} input[type=checkbox]{accent-color:var(--hf-hof-teal)}`
    + `${F} .hs-btn{display:inline-flex;align-items:center;gap:10px;height:44px;padding:0 22px 0 20px;border:1px solid var(--hf-fill-primary);border-radius:0;background:var(--hf-fill-primary);clip-path:var(--hf-clip-chamfer-sm);color:var(--hf-text-on-fill);font:600 16px/1 var(--hf-font-body);cursor:pointer;text-decoration:none}`
    + `${F} [role=status] p,${F} [role=alert]{font:var(--hf-type-body)}`
})()


// The page sits inside Frequency's site frame: headings take their section's colour (the app-wide heading colour never
// wins on the export's dark ground), and nothing scrolls sideways.
const HOF_PAGE_CSS = '[data-house-theme="hearts-on-fire"].hof-page{overflow-x:clip}[data-house-theme="hearts-on-fire"] :is(h1,h2,h3,h4,h5,h6){color:inherit}' + HOF_PHONE_CSS()

/** THE PHONE LAYER (added: the export draws a desktop window only, with no media rule). Below 760px the elements the port
 *  marked `data-hof-m` take a phone shape, and the display sizes step down on the export's own scale. Nothing else moves. */
function HOF_PHONE_CSS(): string {
  const A = '[data-house-theme="hearts-on-fire"]'
  return `@media (max-width:760px){${A}{--hf-type-display-xl:800 60px/0.9 var(--hf-font-display);--hf-type-display-l:800 52px/0.9 var(--hf-font-display);--hf-type-display-m:800 40px/0.92 var(--hf-font-display);--hf-type-display-s:700 30px/0.95 var(--hf-font-display);--hf-type-numeral-l:500 40px/1 var(--hf-font-mono)}`
    + `${A} [data-hof-m~=stack]{grid-template-columns:minmax(0,1fr)!important}`
    + `${A} [data-hof-m~=two]{grid-template-columns:repeat(2,minmax(0,1fr))!important}`
    + `${A} [data-hof-m~=col]{flex-direction:column!important;align-items:stretch!important}`
    + `${A} [data-hof-m~=wrap]{flex-wrap:wrap!important}`
    + `${A} [data-hof-m~=pad]{padding-left:20px!important;padding-right:20px!important}`
    + `${A} [data-hof-m~=gap]{gap:32px!important}`
    + `${A} [data-hof-m~=bleed]{margin-left:-20px!important;margin-right:-20px!important}`
    + `${A} [data-hof-m~=fit]{width:auto!important;min-width:0!important;max-width:100%!important}`
    + `${A} [data-hof-m~=cell]{grid-column:auto!important;grid-row:auto!important}`
    + `${A} h1{font-size:clamp(44px,13vw,64px)!important}`
    + `${A} .hof-topnav{flex-wrap:nowrap!important;flex-direction:row!important;overflow-x:auto;max-width:100%;scrollbar-width:none}`
    + `${A} img{max-width:100%}}`
}
