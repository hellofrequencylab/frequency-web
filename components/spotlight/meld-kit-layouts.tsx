import { MELD_TOKENS_CSS } from '@/lib/theme/meld'
import { MELD_KIT_CSS } from '@/components/sites/meld-kit-css'
import { MELD_FONT_CLASS } from '@/components/sites/meld-fonts'
import { MELD_SPOTLIGHT } from '@/components/spotlight/meld-spotlight-kit'
import type { MeldKitLayoutId } from '@/lib/spotlight/layouts'
import type { MeldSpotlightContent } from '@/lib/spotlight/meld-space-page'

// THE MELD SPOTLIGHT (LIVE-3384): the six whole-page phone layouts of the Meld design export (Stack, Card wall, Story,
// Calendar first, Shop front; Profile draws the Stack, since the export's Profile is a sample host). The markup is the
// export's own, ported by scripts/meld-port-spotlight.mjs; this resolves its doors and fills Calendar first with the
// Space's real gatherings, by date only ("Your host shares the time"). With none, the calendar says so and points to a Circle.
// The phone frame of the template (fixed 390 by 844, the bezel ring) becomes the page: full height, 480 wide at most.

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const MON = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short' })
const DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', day: 'numeric' })
const WKD = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short' })

const PAGE_CSS = '[data-house-theme="meld"].m-page-sp{min-height:100vh;min-height:100dvh}' +
  '[data-house-theme="meld"] .sp{width:100%;max-width:480px;height:auto;min-height:100vh;min-height:100dvh;margin:0 auto;border-radius:0;box-shadow:none}' +
  '[data-house-theme="meld"] .sp .sp__body{overflow:visible}' +
  '[data-house-theme="meld"] .sp .sp__nav{position:sticky;bottom:0}'

function calendarHtml(c: MeldSpotlightContent): string {
  if (!c.events.length) return `<p class="m-soft">Nothing on the calendar yet. A Circle near you is the way in.</p><a class="m-btn m-btn--primary m-btn--block" href="${esc(c.doors.find)}">Find a Circle</a>`
  return `<div class="sp__cal">${c.events.slice(0, 4).map((e) => {
    const at = new Date(e.startsAt)
    return `<a class="sp__slot" href="${esc(e.href)}" style="color:inherit;text-decoration:none"><div class="m-date"><span class="m-date__mo">${MON.format(at)}</span><span class="m-date__day">${DAY.format(at)}</span><span class="m-date__wd">${WKD.format(at)}</span></div><div><strong style="font-size:17px;line-height:22px;display:block">${esc(e.title)}</strong>${e.town ? `<span class="m-small m-muted">${esc(e.town)}</span>` : ''}</div></a>`
  }).join('')}</div>`
}

export function meldSpotlightHtml(look: keyof typeof MELD_SPOTLIGHT, c: MeldSpotlightContent): string {
  const html = MELD_SPOTLIGHT[look]
    .replace(/href="meld:([a-z]+)"/g, (_, d: string) => `href="${esc(c.doors[d] ?? c.doors.home)}"`)
    .replace('<!--meld:spcal-->', calendarHtml(c))
    // The template's eyebrow promises "this week"; live dates may be further out.
    .replace('>Open this week<', '>Coming up<')
  // An empty calendar has no time to share.
  return c.events.length ? html : html.replace('<p class="m-small m-muted">Your host shares the time when you save a spot.</p>', '')
}

export function MeldKitSpotlightLayout({ layout, content }: { layout: MeldKitLayoutId; content: MeldSpotlightContent }) {
  const look = (layout.split(':')[1] ?? 'stack') as keyof typeof MELD_SPOTLIGHT
  return <div className={MELD_FONT_CLASS}>
    <style>{`${MELD_TOKENS_CSS}${MELD_KIT_CSS}${PAGE_CSS}`}</style>
    <div className="m-root m-page-sp" data-house-theme="meld">
      <div className="sp" dangerouslySetInnerHTML={{ __html: meldSpotlightHtml(look in MELD_SPOTLIGHT ? look : 'stack', content) }} />
    </div>
  </div>
}
