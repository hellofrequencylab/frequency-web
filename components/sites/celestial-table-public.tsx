import { mayWearTheme } from '@/lib/theme/site-style'
import { loadMensworkLive, type MwEvent } from '@/lib/sites/menswork-data'
import { appOrigin } from '@/lib/sites/host'
import { CT_TOKENS_CSS } from '@/lib/theme/celestial-table-tokens-css'
import { celestialTableSky, type CtFeast } from '@/lib/sites/celestial-table-sky'
import { CT_KIT_CSS } from './celestial-table-kit-css'
import { CT_FACES } from './celestial-table-faces'
import { CelestialTableBehaviour } from './celestial-table-behaviour'

// THE PUBLIC CELESTIAL TABLE SITE. SitePage hands a page here when the Space wears the private `celestial-table` theme and
// may (mayWearTheme), and the address is one of the two kit pages: the home page and the feast page. The pages are the
// export's own Website template (celestial-table-pages.ts, ported by scripts/ct-port-pages.mjs). Per request this file:
//   · draws the sky for today with the export's own code (lib/sites/celestial-table-sky.ts): the moon phase and disc, the
//     sun and moon signs, and the wheel of the year with today marked;
//   · finds the next feast on the Space's live calendar and fills the next-feast fields from it: its name, its date (never a
//     time), its place, and the season, which the whole page wears as its accent. The export's words describe the feast
//     when the live event is one of its twelve (the Winter Solstice keeps the export's own paragraphs; the others read the
//     export's feast list); an event the list does not name reads its own description. With nothing on the calendar the
//     next feast is the export's next one, with no date ("Date to come"), and its seat link opens the Space's events;
//   · resolves every `ct:<door>` link to a real address.
// Nothing invented is published: no sample date, ticket number or guest.

const PAGE_SLUGS = ['home', 'feast'] as const
export type CtPage = (typeof PAGE_SLUGS)[number]
const TITLES: Record<CtPage, { title: string; description: string }> = {
  home: { title: 'The Celestial Table · Come for dinner. Stay for the people.', description: 'Twelve times a year, the same small table gathers as the season turns. A Frequency Program in Encinitas.' },
  feast: { title: 'The next feast | The Celestial Table', description: 'The next feast at the table: the night, the evening and the questions on the table.' },
}

/** The kit page a site address maps to, or null when this Space or address is not The Celestial Table kit. */
export function ctPageOf(theme: string, slug: string, pageSlug: string): CtPage | null {
  if (theme !== 'celestial-table' || !mayWearTheme('celestial-table', slug)) return null
  return (PAGE_SLUGS as readonly string[]).includes(pageSlug) ? (pageSlug as CtPage) : null
}

export function ctMeta(page: CtPage): { title: string; description: string } {
  return TITLES[page]
}

type Season = CtFeast['season']
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
// Stored starts are the wall clock written as UTC parts (lib/time/zone.ts), so they are read back in UTC. The export writes
// "Sat, Dec 19".
const DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' })
const MONTH_DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })
const SEASON_NAME: Record<Season, string> = { spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter' }
/** The export's season photographs and their own descriptions (the Website template's gallery and arches). */
const SEASON_PHOTO: Record<Season, [string, string]> = {
  winter: ['/sites/celestial-table/photos/solstice-table.jpg', 'Friends around a long candlelit winter table'],
  spring: ['/sites/celestial-table/photos/spring-garden.jpg', 'Friends at a garden lunch with wildflowers in jars'],
  summer: ['/sites/celestial-table/photos/summer-sunset.jpg', 'A long table in a field at sunset'],
  autumn: ['/sites/celestial-table/photos/autumn-laughter.jpg', 'A woman laughing at an autumn harvest table'],
}
/** The season a date falls in, on the export's own grouping of its feasts (Imbolc opens spring; Samhain closes autumn). */
function seasonOf(day: Date): Season {
  const m = day.getUTCMonth()
  return m === 11 || m === 0 ? 'winter' : m <= 4 ? 'spring' : m <= 7 ? 'summer' : 'autumn'
}
/** "The Celestial Table: Winter Solstice (Yule)" -> "Winter Solstice". */
export function ctFeastName(title: string): string {
  return title.replace(/^the celestial table\s*[:·–—-]\s*/i, '').replace(/\s*\([^)]*\)\s*$/, '').trim()
}
function feastFor(name: string): CtFeast | null {
  const n = name.toLowerCase()
  return celestialTableSky.FEASTS.find((f) => f.name.toLowerCase() === n || f.old?.toLowerCase() === n) ?? null
}
const firstSentences = (s: string, max = 260) => {
  const t = s.replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max)
  const stop = cut.lastIndexOf('. ')
  return stop > 80 ? cut.slice(0, stop + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`
}

interface NextFeast {
  name: string
  feast: CtFeast | null
  event: MwEvent | null
  season: Season
  date: string
}

/** The next feast: the Space's next live event, read against the export's feast list; else the export's next feast, undated. */
export function ctNextFeast(events: MwEvent[], now: Date): NextFeast | null {
  const next = events.slice().sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0]
  if (next) {
    const name = ctFeastName(next.title)
    const feast = feastFor(name)
    const at = new Date(next.startsAt)
    return { name, feast, event: next, season: feast?.season ?? seasonOf(at), date: DAY.format(at) }
  }
  const nf = celestialTableSky.nextFeast(now)
  return nf ? { name: nf.feast.name, feast: nf.feast, event: null, season: nf.feast.season, date: 'Date to come' } : null
}

/** "Winter Solstice" -> ["Winter", "Solstice"]: the export sets the last word in the gilt italic. */
const splitName = (name: string): [string, string] => {
  const i = name.lastIndexOf(' ')
  return i < 0 ? ['', name] : [name.slice(0, i), name.slice(i + 1)]
}
/** "The longest night, and the light returning." -> "the longest night, and the light returning" (the export's voice line). */
const voiceOf = (s: string) => s.charAt(0).toLowerCase() + s.slice(1).replace(/\.$/, '')

function fieldsFor(nf: NextFeast, kit: CtKit): Record<string, string> {
  const sky = celestialTableSky
  const f = nf.feast
  const [nameA, nameB] = splitName(nf.name)
  const winter = f?.id === 'winter-solstice'
  const described = nf.event?.description ? firstSentences(nf.event.description) : ''
  const order = f ? [...sky.FEASTS].sort((a, b) => a.night.localeCompare(b.night)).indexOf(f) + 1 : 0
  const place = nf.event?.location?.trim()
  const glyphName = f ? sky.feastGlyph(f) : 'sun'
  return {
    name: esc(nf.name), nameA: esc(nameA), nameB: esc(nameB), season: nf.season, Season: SEASON_NAME[nf.season], date: esc(nf.date),
    place: esc(place && place.length <= 48 ? place : 'Address comes with your seat'),
    no: order ? `<b>No. ${String(order).padStart(2, '0')}</b>` : '',
    glyphName, glyph: sky.icon(glyphName),
    nextLead: winter ? kit.CT_WINTER.nextLead : esc(f ? `${f.celebrates} ${f.mood}` : described || 'The season sets the mood. The people make the night.'),
    voice: esc(winter ? kit.CT_WINTER.voice : f ? voiceOf(f.celebrates) : 'all following the same sky'),
    storyTitle: winter ? kit.CT_WINTER.storyTitle : f ? `${esc(splitName(f.mood.replace(/\.$/, ''))[0])} <em>${esc(splitName(f.mood.replace(/\.$/, ''))[1])}</em>` : 'The season sets the mood. <em>The people make the night.</em>',
    storyLead: winter ? kit.CT_WINTER.storyLead : esc(f ? `${f.celebrates} ${described}`.trim() : described || 'The season sets the mood. The people make the night.'),
    signature: f ? sky.signature(f) : '',
    menu: winter ? kit.CT_WINTER.menu : esc(f?.menu ?? 'A seasonal meal, shared family style.'),
    q1: esc(f?.questions[0] ?? ''), q2: esc(f?.questions[1] ?? ''),
    photo: SEASON_PHOTO[nf.season][0], photoAlt: esc(SEASON_PHOTO[nf.season][1]),
  }
}

const fill = (html: string, fields: Record<string, string>) => html.replace(/§([A-Za-z0-9]+)§/g, (m, k: string) => fields[k] ?? '')

/** The export's hydrate, on the server: the sky for today and the next feast's name and date in every `data-sky` slot. */
function drawSky(html: string, now: Date, nf: NextFeast | null): string {
  const sky = celestialTableSky
  const s = sky.sky(now)
  const text: Record<string, string> = {
    phase: s.phaseName, 'phase-reading': s.phaseReading, 'sun-sign': s.sunSignName, 'moon-sign': s.moonSignName, 'season-reading': s.seasonReading,
    ...(nf ? { 'next-name': nf.name, 'next-date': nf.date } : {}),
  }
  return html
    .replace(/(<([a-z0-9]+)[^>]*\sdata-sky="([a-z-]+)"[^>]*>)([^<]*)(<\/\2>)/g, (m, open: string, _tag: string, key: string, _old: string, close: string) => {
      if (key === 'moon') return `${open}${sky.moonDisc(s, Number(/data-size="(\d+)"/.exec(open)?.[1] ?? 40))}${close}`
      if (key === 'sun-icon') return `${open}${sky.icon(`sign-${s.sunSign}`, s.sunSignName)}${close}`
      return key in text ? `${open}${esc(text[key])}${close}` : m
    })
    .replace(/(<div[^>]*\sdata-wheel[^>]*>)(<\/div>)/g, (_, open: string, close: string) => `${open}${sky.wheel(now)}${close}`)
    .replace(/(<div[^>]*\sdata-crown[^>]*>)(<\/div>)/g, (_, open: string, close: string) => `${open}${sky.crown(now)}${close}`)
}

type CtKit = typeof import('./celestial-table-pages')

/** The page's markup, from the saved export template and the live Space. PURE (no fetch), so a script can draw it too. */
export function ctPageHtml(kit: CtKit, { page, slug, siteBase, origin, contactHref, events, now }: {
  page: CtPage; slug: string; siteBase: string; origin: string; contactHref: string; events: MwEvent[]; now: Date
}): { html: string; season: Season } {
  const nf = ctNextFeast(events, now)
  const season: Season = nf?.season ?? 'winter'
  const homeHref = siteBase || '/'
  const spaceUrl = `${origin}/spaces/${slug}`
  const seat = nf?.event ? `${origin}/events/${nf.event.slug}` : `${spaceUrl}/events`
  const doors: Record<string, string> = {
    home: homeHref, feast: `${siteBase}/feast`, seat, next: page === 'home' ? '#next' : seat,
    ics: nf?.event ? `${origin}/events/${nf.event.slug}/event.ics` : `${origin}/spaces/${slug}/calendar.ics`, calendar: `${origin}/spaces/${slug}/calendar.ics`,
    join: `${spaceUrl}/memberships`, host: `${origin}/circles/starter/celestial-table`, notes: spaceUrl,
    contact: contactHref, frequency: `${origin}/about`, programs: `${origin}/discover`,
  }
  const resolve = (html: string) => html
    .replace(/href="ct:home#([a-z-]+)"/g, (_, id: string) => `href="${page === 'home' ? `#${id}` : esc(`${homeHref}#${id}`)}"`)
    .replace(/href="ct:([a-z]+)"/g, (_, d: string) => `href="${esc(doors[d] ?? homeHref)}"`)

  const fields = nf ? fieldsFor(nf, kit) : null
  let main = page === 'home' ? kit.CT_HOME : kit.CT_FEAST
  if (page === 'home') main = main.replace('<!--ct:next-->', fields ? kit.CT_NEXT : '')
  if (fields) main = fill(main, fields)
  // A feast the export's list does not name has no questions for the table: that section stands down.
  if (page === 'feast' && !fields?.q1) main = main.replace(/<section[^>]*data-role="statement"[\s\S]*?<\/section>/, '')
  // The hero's "at the <next feast>" reads only when there is one.
  if (!fields) main = main.replace(/<span class="ct-hide-sm"> at the [^<]*<\/span>/, '')

  // The phone's feast list carries the export's proposed nights; each reads its live date instead, or none until it is set.
  if (page === 'home') {
    const live = new Map<string, string>()
    for (const e of events.slice().sort((x, y) => x.startsAt.localeCompare(y.startsAt))) {
      const n = ctFeastName(e.title).toLowerCase()
      if (!live.has(n)) live.set(n, MONTH_DAY.format(new Date(e.startsAt)))
    }
    main = main.replace(/(<div data-part="row"><span data-part="date">)[^<]*(<\/span><div><h3 data-part="name">)([^<]*)(<\/h3>)/g,
      (_, a: string, b: string, name: string, c: string) => `${a}${esc(live.get(name.trim().toLowerCase()) ?? '')}${b}${name}${c}`)
  }

  const chrome = (s: string) => drawSky(resolve(fields ? fill(s, fields) : s), now, nf)
  const html = `${celestialTableSky.spriteHtml()}<div class="ct-page">${chrome(kit.CT_HEADER)}${chrome(kit.CT_MINIBAR)}<main>${drawSky(resolve(main), now, nf)}</main>${chrome(kit.CT_FOOTER)}</div>${nf ? chrome(kit.CT_STICKYBAR) : ''}`
  return { html, season }
}

// The page sits inside Frequency's site frame: headings take their section's colour (the app-wide heading colour never
// wins on the export's dark bands), and nothing scrolls sideways.
const CT_PAGE_CSS = '[data-house-theme="celestial-table"].ct-root{overflow-x:clip}[data-house-theme="celestial-table"] :is(h1,h2,h3,h4,h5,h6){color:inherit}[data-house-theme="celestial-table"] [data-part="row"]>[data-part="date"]:empty{visibility:hidden}'

/** Everything the page needs in one stylesheet: the export's faces, tokens, kit sheet and the frame rules. */
export const CT_PAGE_STYLES = () => `${CT_FACES}${CT_TOKENS_CSS}${CT_KIT_CSS}${CT_PAGE_CSS}`

export async function CelestialTablePublicPage({ space, page, siteBase, contactHref }: { space: { id: string; slug: string }; page: CtPage; siteBase: string; contactHref: string }) {
  const kit = await import('./celestial-table-pages')
  const live = await loadMensworkLive(space.id, { events: true, circles: false, journeys: false })
  const { html, season } = ctPageHtml(kit, { page, slug: space.slug, siteBase, origin: appOrigin(), contactHref, events: live.events, now: new Date() })
  return <div>
    <link rel="preload" href="/sites/celestial-table/fonts/Fraunces-Variable.woff2" as="font" type="font/woff2" crossOrigin="" />
    <link rel="preload" href="/sites/celestial-table/fonts/Outfit-Variable.woff2" as="font" type="font/woff2" crossOrigin="" />
    <style>{CT_PAGE_STYLES()}</style>
    <div className="ct-root" data-house-theme="celestial-table" data-theme="parchment" data-season={season} dangerouslySetInnerHTML={{ __html: html }} />
    <CelestialTableBehaviour />
  </div>
}
