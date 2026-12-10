import { mayWearTheme } from '@/lib/theme/site-style'
import { loadMensworkLive, type MwCircle, type MwEvent } from '@/lib/sites/menswork-data'
import { appOrigin } from '@/lib/sites/host'
import { MELD_TOKENS_CSS } from '@/lib/theme/meld'
import { MELD_KIT_CSS } from './meld-kit-css'
import { MELD_FONT_CLASS } from './meld-fonts'
import { MeldHeaderBehaviour } from './meld-header'
import { MELD_ANNOUNCE, MELD_FOOTER, MELD_HEADER, MELD_MENU, MELD_PAGES, MELD_PAGE_SLUGS, type MeldPage } from './meld-pages'

// THE PUBLIC MELD SITE (LIVE-3383). SitePage hands a page here when the Space wears the private `meld` theme and may
// (mayWearTheme), and the address is one of the six kit pages. The pages are the export's own markup (meld-pages.ts,
// ported by scripts/meld-port-pages.mjs); this file resolves each `meld:<door>` link to a real address, fills the events
// and Circles slots from the live Space, and drops a slot's section when the Space has nothing to show, so nothing
// invented is ever published. Meld shows no set day, time or length (owner 2026-12-09): a gathering shows its date and
// "Your host shares the time"; a Circle shows its name and town.

/** The kit page a site address maps to, or null when this Space or address is not the Meld kit. */
export function meldPageOf(theme: string, slug: string, pageSlug: string): MeldPage | null {
  if (theme !== 'meld' || !mayWearTheme('meld', slug)) return null
  return (MELD_PAGE_SLUGS as readonly string[]).includes(pageSlug) ? (pageSlug as MeldPage) : null
}

export function meldMeta(page: MeldPage): { title: string; description: string } {
  const { title, description } = MELD_PAGES[page]
  return { title, description }
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
// Stored starts are the wall clock written as UTC parts (lib/time/zone.ts), so they are read back in UTC.
const MON = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short' })
const DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', day: 'numeric' })
const WKD = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short' })
const EVENTS_SHOWN = 6
const CIRCLES_SHOWN = 6

/** The export's gathering row (HomePage, gatherings rows), with the live event's words. */
function eventsHtml(events: MwEvent[], origin: string): string {
  return `<ul data-part="list">${events.map((e) => {
    const at = new Date(e.startsAt)
    return `<li data-part="item" class="r-row"><div data-part="date"><span>${MON.format(at)}</span><b>${DAY.format(at)}</b><span>${WKD.format(at)}</span></div><div style="display:grid;gap:6px"><h3 data-part="name">${esc(e.title)}</h3><p data-part="meta">Address comes with your RSVP · Your host shares the time</p></div><div data-part="actions"><a class="m-btn m-btn--secondary" href="${origin}/events/${esc(e.slug)}" data-part="cta">Save a spot</a></div></li>`
  }).join('')}</ul>`
}

/** The export's finder card (HomePage, chapters finder), with the live Circle's name and town. */
function circlesHtml(circles: MwCircle[], origin: string, start: string): string {
  const cards = circles.map((c) => `<li data-part="item" class="r-card" style="padding:18px"><h3 data-part="name"><a href="${origin}/circles/${esc(c.slug)}" style="color:inherit;text-decoration:none">${esc(c.name)}</a></h3><p data-part="meta">${esc(c.neighborhood?.trim() || 'North County')}</p></li>`)
  cards.push(`<li data-part="item" class="r-card" style="padding:18px"><h3 data-part="name">None near you yet?</h3><p data-part="meta"><a href="${start}">Start one</a>. Your home, your shop or the library all work.</p></li>`)
  return `<ul data-part="list" style="gap:12px">${cards.join('')}</ul>`
}

// LIVE-3395: the export's own font files (public/sites/meld/fonts, byte for byte). Under the shared family names the
// platform's variable Bricolage won the match, so display lines set narrower than the export and wrapped differently.
// Own family names make the page draw with exactly the faces the export ships.
const MELD_FACES = [
  ['Meld Display', 'BricolageGrotesque-600', 600, 'normal'], ['Meld Display', 'BricolageGrotesque-800', 800, 'normal'],
  ['Meld Sans', 'HankenGrotesk-400', 400, 'normal'], ['Meld Sans', 'HankenGrotesk-400italic', 400, 'italic'],
  ['Meld Sans', 'HankenGrotesk-600', 600, 'normal'], ['Meld Sans', 'HankenGrotesk-700', 700, 'normal'],
].map(([family, file, weight, style]) => `@font-face{font-family:"${family}";src:url(/sites/meld/fonts/${file}.woff2) format("woff2");font-weight:${weight};font-style:${style};font-display:swap}`).join('')
const MELD_FACE_TOKENS = '[data-house-theme="meld"]{--ml-font-display:"Meld Display","Bricolage Grotesque","Hanken Grotesk",system-ui,sans-serif;--ml-font-sans:"Meld Sans","Hanken Grotesk",system-ui,-apple-system,"Segoe UI",sans-serif}'

const dropSection = (html: string, slot: string) => html.replace(new RegExp(`<section[^>]*data-meld-slot="${slot}"[\\s\\S]*?</section>`, 'g'), '')

export async function MeldPublicPage({ space, page, siteBase, contactHref }: { space: { id: string; slug: string }; page: MeldPage; siteBase: string; contactHref: string }) {
  const origin = appOrigin()
  const live = await loadMensworkLive(space.id, { events: true, circles: true, journeys: false })
  const at = (p: string) => (p === 'home' ? siteBase || '/' : `${siteBase}/${p}`)
  const start = `${origin}/circles/starter/meld`
  const doors: Record<string, string> = {
    home: at('home'), find: at('find'), ways: at('ways'), about: at('about'), join: at('join'), host: at('host'),
    start, signin: `${origin}/sign-in`, contact: contactHref, privacy: `${origin}/privacy`, terms: `${origin}/terms`,
  }
  const resolve = (html: string) => html.replace(/href="meld:([a-z]+)"/g, (_, d: string) => `href="${esc(doors[d] ?? doors.home)}"`)

  const events = live.events.slice().sort((a, b) => a.startsAt.localeCompare(b.startsAt)).slice(0, EVENTS_SHOWN)
  const circles = live.circles.filter((c) => c.status !== 'archived').slice(0, CIRCLES_SHOWN)
  let main = MELD_PAGES[page].html
  main = events.length ? main.replaceAll('<!--meld:events-->', eventsHtml(events, origin)) : dropSection(main, 'events')
  main = main.replaceAll('<!--meld:circles-->', circlesHtml(circles, origin, start))

  // The header marks the page you are on, and carries the phone sheet (hidden until the menu button opens it).
  const here = doors[page]
  const header = resolve(MELD_HEADER)
    .replace(`href="${esc(here)}"`, `href="${esc(here)}" aria-current="page"`)
    .replace('</header>', `${resolve(MELD_MENU).replace('<nav class="m-menu"', '<nav class="m-menu" hidden')}</header>`)
  const html = `${resolve(MELD_ANNOUNCE)}${header}<main>${resolve(main)}</main>${resolve(MELD_FOOTER)}`
  return <div className={MELD_FONT_CLASS}>
    <link rel="preload" href="/sites/meld/fonts/BricolageGrotesque-800.woff2" as="font" type="font/woff2" crossOrigin="" />
    <link rel="preload" href="/sites/meld/fonts/HankenGrotesk-400.woff2" as="font" type="font/woff2" crossOrigin="" />
    {/* LIVE-3393: headings inherit their section color, so the app-wide heading color never hides them on a dark band. */}
    <style>{`${MELD_FACES}${MELD_TOKENS_CSS}${MELD_FACE_TOKENS}${MELD_KIT_CSS}[data-house-theme="meld"].m-page{overflow-x:clip}[data-house-theme="meld"] :is(h1,h2,h3,h4,h5,h6){color:inherit}`}</style>
    <div className="m-root m-page" data-house-theme="meld" dangerouslySetInnerHTML={{ __html: html }} />
    <MeldHeaderBehaviour />
  </div>
}
