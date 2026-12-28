import { mayWearTheme } from '@/lib/theme/site-style'
import { loadMensworkLive } from '@/lib/sites/menswork-data'
import { appOrigin } from '@/lib/sites/host'
import { DANIEL_TYACK_FONT_CLASS } from './daniel-tyack-fonts'
import { danielTyackEditorPreviewCss } from './daniel-tyack-css'
import { KitPlacements } from './kit-placements'
import { DanielTyackSite, type DanielTyackEvent } from './daniel-tyack-site'
import { DANIEL_TYACK_PAGES, type DanielTyackPage } from './daniel-tyack-pages'

// THE PUBLIC DANIEL TYACK SITE, SERVER HALF (LIVE-3162). SitePage hands a page here when the Space wears the private
// `daniel-tyack` theme and may (mayWearTheme), and the page is one of the kit's seven. Any other page address falls
// through to the normal site render, so nothing the owner saved later is hidden.

const EVENTS_SHOWN = 6

/** The kit page a site address maps to, or null when this Space or address is not the Daniel Tyack kit. */
export function danielTyackPageOf(theme: string, slug: string, pageSlug: string): DanielTyackPage | null {
  if (theme !== 'daniel-tyack' || !mayWearTheme('daniel-tyack', slug)) return null
  return (DANIEL_TYACK_PAGES as readonly string[]).includes(pageSlug) ? (pageSlug as DanielTyackPage) : null
}

// Stored starts are the wall clock written as UTC parts (lib/time/zone.ts), so they are read back in UTC.
const WHEN = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

export async function DanielTyackPublicPage({ spaceId, slug, page, siteBase, preferences }: { spaceId: string; slug: string; page: DanielTyackPage; siteBase: string; preferences?: unknown }) {
  const origin = appOrigin()
  const wantsEvents = page === 'home' || page === 'frequency'
  const live = wantsEvents ? await loadMensworkLive(spaceId, { events: true, circles: false, journeys: false }) : { events: [] }
  const events: DanielTyackEvent[] = live.events
    .slice()
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .slice(0, EVENTS_SHOWN)
    .map((event) => ({ id: event.id, title: event.title, when: WHEN.format(new Date(event.startsAt)).replace(/, (\d)/, ' · $1'), place: event.location, href: `${origin}/events/${event.slug}` }))
  return <div className={DANIEL_TYACK_FONT_CLASS}>
    <style>{danielTyackEditorPreviewCss()}</style>
    <KitPlacements preferences={preferences} />
    <DanielTyackSite page={page} slug={slug} siteBase={siteBase} origin={origin} events={events} />
  </div>
}

export { danielTyackMeta } from './daniel-tyack-pages'
