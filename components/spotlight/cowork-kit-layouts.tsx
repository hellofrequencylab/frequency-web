import { COWORK_ACCENT_CSS, COWORK_TOKENS_CSS, coworkScheme, toCowork } from '@/lib/theme/cowork'
import { MELD_KIT_CSS } from '@/components/sites/meld-kit-css'
import { MELD_FONT_CLASS } from '@/components/sites/meld-fonts'
import { MELD_SPOTLIGHT } from '@/components/spotlight/meld-spotlight-kit'
import type { CoworkKitLayoutId } from '@/lib/spotlight/layouts'
import type { CoworkSpotlightContent } from '@/lib/spotlight/cowork-space-page'

// THE CO-WORK SPOTLIGHT (LIVE-4284): the six whole-page phone looks of the public Co-Work theme. The markup is Meld's own
// (components/spotlight/meld-spotlight-kit.ts, read and never changed), with everything that was Meld's swapped for the Space's:
// its name, logo (or first letter) and tagline in the header, neutral coworking copy on the doors, Co-Work's own illustrations
// and a plain home icon in the nav. Calendar first draws the Space's real gatherings by date. The phone frame becomes the page:
// full height, 480 wide at most. The Space's brand accent picks the Clay, Sea or Sun family.

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const MON = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short' })
const DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', day: 'numeric' })
const WKD = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short' })

const ROOT = '[data-house-theme="cowork"]'
const PAGE_CSS = `${ROOT}.m-page-sp{min-height:100vh;min-height:100dvh}` +
  `${ROOT} .sp{width:100%;max-width:480px;height:auto;min-height:100vh;min-height:100dvh;margin:0 auto;border-radius:0;box-shadow:none}` +
  `${ROOT} .sp .sp__body{overflow:visible}` +
  `${ROOT} .sp .sp__nav{position:sticky;bottom:0}` +
  `${ROOT} .sp__av img{width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block}` +
  `${ROOT} .sp__av .cw-initial{display:grid;place-items:center;width:100%;height:100%;border-radius:inherit;background:var(--ml-clay);font-family:var(--ml-font-display,inherit);font-weight:800;font-size:24px;color:var(--ml-on-clay)}`
const CSS = `${COWORK_TOKENS_CSS}${COWORK_ACCENT_CSS}${toCowork(MELD_KIT_CSS)}${PAGE_CSS}`

const HOME_ICON = '<span data-icon="home"><svg class="m-icon" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 11.5 12 5l8 6.5"></path><path d="M6 10v9.5h12V10"></path><path d="M10 19.5v-5h4v5"></path></svg></span>'

/** Meld's words on the doors, and the neutral Co-Work words that replace them (longest first, so no swap breaks another). */
const COPY: [string, string][] = [
  ['Don’t build it alone. Free, local, every size of business.', 'Work side by side, on purpose. Free to join.'],
  ['Business owners meeting on purpose, helping each other grow. Free.', 'People who make things, meeting on purpose and helping each other out. Free.'],
  ['Don’t build it <span class="m-scribble">alone.</span>', 'Work together, <span class="m-scribble">on purpose.</span>'],
  ['For established businesses · Free', 'Cafes, studios, libraries · Free'],
  ['Homes, businesses, public spaces', 'Cafes, libraries, living rooms'],
  ['For established businesses', 'Open your door to a table'],
  ['Coworking, mixers, breakouts', 'Coworking, coffee, show and tell'],
  ['A local spot that hosts a Circle, door open', 'A local spot that hosts a table, door open'],
  ['Become a Cornerstone', 'Host a table'],
  ['The Meld Channel', 'Questions welcome'],
  ['Find a Circle', 'Find a table'],
  ['Start a Circle', 'Start a table'],
  ['Join a Circle', 'Join a table'],
  ['>Cornerstones<', '>Host<'],
  ['>Cornerstone<', '>Venue<'],
  ['>Circles<', '>Tables<'],
]

function avatar(c: CoworkSpotlightContent): string {
  const inner = c.logo ? `<img src="${esc(c.logo)}" alt="" loading="lazy">` : `<span class="cw-initial" aria-hidden="true">${esc((c.name.trim()[0] ?? '·').toUpperCase())}</span>`
  return `<span class="sp__av">${inner}</span>`
}

function calendarHtml(c: CoworkSpotlightContent): string {
  if (!c.events.length) return `<p class="m-soft">Nothing on the calendar yet. Find a table near you, or start one.</p><a class="m-btn m-btn--primary m-btn--block" href="${esc(c.doors.find ?? c.doors.home ?? '#')}">Find a table</a>`
  return `<div class="sp__cal">${c.events.slice(0, 4).map((e) => {
    const at = new Date(e.startsAt)
    return `<a class="sp__slot" href="${esc(e.href)}" style="color:inherit;text-decoration:none"><div class="m-date"><span class="m-date__mo">${MON.format(at)}</span><span class="m-date__day">${DAY.format(at)}</span><span class="m-date__wd">${WKD.format(at)}</span></div><div><strong style="font-size:17px;line-height:22px;display:block">${esc(e.title)}</strong>${e.town ? `<span class="m-small m-muted">${esc(e.town)}</span>` : ''}</div></a>`
  }).join('')}</div>`
}

/** One of the six looks as HTML for this Space. Pure. */
export function coworkSpotlightHtml(look: keyof typeof MELD_SPOTLIGHT, c: CoworkSpotlightContent): string {
  let html = MELD_SPOTLIGHT[look]
    .replace(/<span class="sp__av" data-theme="dusk"><span data-logo="mark">[\s\S]*?<\/svg><\/span><\/span><\/span>/g, avatar(c))
    .replace(/<div class="sp__name">Meld<\/div>/g, `<div class="sp__name">${esc(c.name)}</div>`)
    .replace(/<div class="sp__handle">[^<]*<\/div>/g, c.tagline ? `<div class="sp__handle">${esc(c.tagline)}</div>` : '')
    .replace(/<span data-icon="meld">[\s\S]*?<\/svg><\/span>/g, HOME_ICON)
    .replaceAll('/sites/meld/illustrations/', '/sites/cowork/illustrations/')
    .replace(/href="meld:([a-z]+)"/g, (_, d: string) => `href="${esc(c.doors[d] ?? c.doors.home ?? '#')}"`)
    .replace('<!--meld:spcal-->', calendarHtml(c))
    .replace('>Open this week<', '>Coming up<')
  for (const [from, to] of COPY) html = html.replaceAll(from, to)
  return c.events.length ? html : html.replace('<p class="m-small m-muted">Your host shares the time when you save a spot.</p>', '')
}

export function CoworkKitSpotlightLayout({ layout, content, accent }: { layout: CoworkKitLayoutId; content: CoworkSpotlightContent; accent?: string | null }) {
  const look = (layout.split(':')[1] ?? 'stack') as keyof typeof MELD_SPOTLIGHT
  return <div className={MELD_FONT_CLASS}>
    <style>{CSS}</style>
    <div className="m-root m-page-sp" data-house-theme="cowork" data-th="day" data-scheme={coworkScheme(accent)}>
      <div className="sp" dangerouslySetInnerHTML={{ __html: coworkSpotlightHtml(look in MELD_SPOTLIGHT ? look : 'stack', content) }} />
    </div>
  </div>
}
