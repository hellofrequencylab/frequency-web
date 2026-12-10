import { CT_TOKENS_CSS } from '@/lib/theme/celestial-table-tokens-css'
import { CT_KIT_CSS } from '@/components/sites/celestial-table-kit-css'
import { CT_FACES } from '@/components/sites/celestial-table-faces'
import { CT_SPOTLIGHT, CT_SPOTLIGHT_ROW } from '@/components/spotlight/celestial-table-spotlight-kit'
import { celestialTableSky } from '@/lib/sites/celestial-table-sky'
import { ctFeastName, ctNextFeast, splitName } from '@/lib/sites/celestial-table-next'
import type { CelestialTableKitLayoutId } from '@/lib/spotlight/layouts'
import type { CtSpotlightContent } from '@/lib/spotlight/ct-space-page'

// THE CELESTIAL TABLE SPOTLIGHT: the whole-page phone looks of the design export (Stack, Card wall, Story, Calendar first,
// Profile; Shop front draws the Stack, since the export's shop is a sample). The markup is the export's own, ported by
// scripts/ct-port-spotlight.mjs; this resolves its doors, fills the next feast from the Space's live calendar (its name,
// date and place, never a time; the season it falls in is the page's accent), and fills Calendar first with the real
// feasts. With none, the calendar says so and points to the wheel of the year. The export's phone frame becomes the page:
// full height, 480 wide at most. The theme dresses this page only: the core Frequency theme is never touched.

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const MON = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short' })
const DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', day: 'numeric' })
const WKD = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short' })
const PHOTO = { winter: 'solstice-table', spring: 'spring-garden', summer: 'summer-sunset', autumn: 'autumn-laughter' } as const

const A = '[data-house-theme="celestial-table"]'
const PAGE_CSS = `${A}.ct-spage{min-height:100vh;min-height:100dvh;background:var(--c-canvas)}` +
  `${A}.ct-spage>.ct-sp{width:100%;max-width:480px;min-height:100vh;min-height:100dvh;margin:0 auto;box-sizing:border-box;overflow-x:clip;border-radius:0}` +
  `${A}.ct-spage a{text-decoration:none}${A} :is(h1,h2,h3,h4,h5,h6){color:inherit}`

/** One row per real feast, in the export's own row; the time stays with the host. */
function calendarHtml(c: CtSpotlightContent): string {
  const events = c.events.slice().sort((a, b) => a.startsAt.localeCompare(b.startsAt)).slice(0, 4)
  if (!events.length) return `<li><div><b>The next feasts are being set</b><small><a href="${esc(c.doors.feasts)}">See the wheel of the year</a></small></div></li>`
  return events.map((e) => {
    const at = new Date(e.startsAt)
    return CT_SPOTLIGHT_ROW
      .replace('§MON§', MON.format(at)).replace('§DAY§', DAY.format(at)).replace('§DOW§', WKD.format(at))
      .replace('§HREF§', esc(`${c.origin}/events/${e.slug}`)).replace('§TITLE§', esc(ctFeastName(e.title)))
      .replace('§WHERE§', esc(e.location?.trim() || 'Twelve seats'))
  }).join('')
}

export function celestialTableSpotlightHtml(look: keyof typeof CT_SPOTLIGHT, c: CtSpotlightContent, now: Date): { html: string; season: string } {
  const nf = ctNextFeast(c.events, now)
  const [nameA, nameB] = splitName(nf?.name ?? '')
  const days = nf?.event ? Math.round((Date.UTC(new Date(nf.event.startsAt).getUTCFullYear(), new Date(nf.event.startsAt).getUTCMonth(), new Date(nf.event.startsAt).getUTCDate()) - Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())) / 86400000) : null
  const f = nf?.feast
  const fields: Record<string, string> = {
    name: esc(nf?.name ?? 'The next feast'), nameA: esc(nameA), nameB: esc(nameB), date: esc(nf?.date ?? 'Date to come'),
    when: days === null ? '' : days <= 0 ? ' · Tonight' : days === 1 ? ' · Tomorrow' : ` · ${days} days`,
    lead: esc(f?.id === 'winter-solstice' ? 'The longest night of the year is a good night not to be alone.' : f?.celebrates ?? 'The season sets the mood. The people make the night.'),
    place: esc(nf?.event?.location?.trim() || 'Address comes with your seat'),
    photo: `/sites/celestial-table/photos/${PHOTO[nf?.season ?? 'winter']}.jpg`, season: nf?.season ?? 'winter',
  }
  const html = `${celestialTableSky.spriteHtml()}${CT_SPOTLIGHT[look]
    .replace(/href="ct:([a-z]+)"/g, (_, d: string) => `href="${esc(c.doors[d] ?? c.doors.home)}"`)
    .replace(/§([A-Za-z]+)§/g, (m, k: string) => fields[k] ?? m)
    .replace('<!--ct:spcal-->', calendarHtml(c))}`
  return { html, season: nf?.season ?? 'winter' }
}

export function CelestialTableKitSpotlightLayout({ layout, content }: { layout: CelestialTableKitLayoutId; content: CtSpotlightContent }) {
  const name = (layout.split(':')[1] ?? 'stack') as keyof typeof CT_SPOTLIGHT
  const { html, season } = celestialTableSpotlightHtml(name in CT_SPOTLIGHT ? name : 'stack', content, new Date())
  return <div>
    <link rel="preload" href="/sites/celestial-table/fonts/Fraunces-Variable.woff2" as="font" type="font/woff2" crossOrigin="" />
    <style>{`${CT_FACES}${CT_TOKENS_CSS}${CT_KIT_CSS}${PAGE_CSS}`}</style>
    <div className="ct-spage" data-house-theme="celestial-table" data-theme="parchment" data-season={season} dangerouslySetInnerHTML={{ __html: html }} />
  </div>
}
