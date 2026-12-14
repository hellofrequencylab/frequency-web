import { HOF_TOKENS_CSS } from '@/lib/theme/hearts-on-fire-tokens-css'
import { HOF_KIT_CSS } from '@/components/sites/hearts-on-fire-kit-css'
import { HOF_FACES } from '@/components/sites/hearts-on-fire-faces'
import { HOF_SPOTLIGHT, HOF_SPOTLIGHT_ROW } from '@/components/spotlight/hearts-on-fire-spotlight-kit'
import type { HofKitLayoutId } from '@/lib/spotlight/layouts'
import type { HofSpotlightContent } from '@/lib/spotlight/hof-space-page'

// THE HEARTS ON FIRE SPOTLIGHT (LIVE-3403): the whole-page phone layouts of the Hearts on Fire design export (Stack, Card
// wall, Story, Calendar first; Shop front and Profile draw the Stack, since the export's are a sample shop and a sample
// host). The markup is the export's own, ported line for line by scripts/hof-port-spotlight.mjs; this resolves its doors
// and fills Calendar first with the Space's real gatherings, by date only. With none, the calendar says so and points to
// the Circles. The export's phone frame (390 by 844) becomes the page's top: as tall as its doors, 480 wide at most, so the owner's
// blocks below follow straight on (LIVE-3505: a forced full height left an empty band above them). The theme dresses
// this page only: the core Frequency theme is never touched (owner 2026-12-10).

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const MON = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short' })
const DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', day: 'numeric' })
const WKD = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short' })

const A = '[data-house-theme="hearts-on-fire"]'
const PAGE_CSS = `${A}.hof-sp{background:var(--hf-depth-page,var(--hf-bg-page));color:var(--hf-text-primary)}` +
  `${A}.hof-sp>div{width:100%;max-width:480px;min-height:0!important;margin:0 auto;box-sizing:border-box;overflow-x:clip}` +
  `${A}.hof-sp a{text-decoration:none}${A} :is(h1,h2,h3,h4,h5,h6){color:inherit}`

/** One row per real gathering, in the export's own row; the time stays with the host. */
function calendarHtml(c: HofSpotlightContent): string {
  if (!c.events.length) {
    return `<p style="font: var(--hf-type-body); color: var(--hf-text-muted); margin: 0;">Nothing on the calendar yet. A circle near you is the way in.</p>` +
      `<a href="${esc(c.doors.circles)}" style="font: var(--hf-type-label-s); letter-spacing: var(--hf-tracking-label); text-transform: uppercase; color: var(--hf-text-link);">Find a circle</a>`
  }
  return c.events.slice(0, 4).map((e) => {
    const at = new Date(e.startsAt)
    return HOF_SPOTLIGHT_ROW
      .replace('§MON§', MON.format(at)).replace('§DAY§', DAY.format(at)).replace('§DOW§', WKD.format(at))
      .replace('§TIME§ · §WHERE§', esc(e.town ?? 'North County')).replace('§TITLE§', esc(e.title))
      .replace(/<span[^>]*>§SPOTS§<\/span>/, '').replace('§HREF§', esc(e.href))
  }).join('')
}

/** The page's one h1 (SCAN-1620): every look but Story set the name in a styled div, so the Spotlight had no h1 at
 *  all. The first name div becomes an h1 with the same look (margin reset, since an h1 brings one). */
function withNameHeading(html: string): string {
  if (html.includes('<h1')) return html
  return html.replace(/<div style="([^"]*)">Hearts on Fire<\/div>/, '<h1 style="$1 margin: 0;">Hearts on Fire</h1>')
}

function hofSpotlightHtml(look: keyof typeof HOF_SPOTLIGHT, c: HofSpotlightContent): string {
  return withNameHeading(HOF_SPOTLIGHT[look])
    .replace(/href="hof:([a-z]+)"/g, (_, d: string) => `href="${esc(c.doors[d] ?? c.doors.home)}"`)
    .replace('<!--hof:spcal-->', calendarHtml(c))
}

export function HofKitSpotlightLayout({ layout, content }: { layout: HofKitLayoutId; content: HofSpotlightContent }) {
  const look = (layout.split(':')[1] ?? 'stack') as keyof typeof HOF_SPOTLIGHT
  return <div>
    <link rel="preload" href="/sites/hearts-on-fire/fonts/SofiaSansExtraCondensed-600-800.woff2" as="font" type="font/woff2" crossOrigin="" />
    <link rel="preload" href="/sites/hearts-on-fire/fonts/Barlow-400.woff2" as="font" type="font/woff2" crossOrigin="" />
    <style>{`${HOF_FACES}${HOF_TOKENS_CSS}${HOF_KIT_CSS}${PAGE_CSS}`}</style>
    <div className="hof-sp" data-house-theme="hearts-on-fire" dangerouslySetInnerHTML={{ __html: hofSpotlightHtml(look in HOF_SPOTLIGHT ? look : 'stack', content) }} />
  </div>
}
