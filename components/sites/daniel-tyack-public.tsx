import { mayWearTheme } from '@/lib/theme/site-style'
import { loadMensworkLive } from '@/lib/sites/menswork-data'
import { appOrigin } from '@/lib/sites/host'
import { DANIEL_TYACK_FONT_CLASS } from './daniel-tyack-fonts'
import { danielTyackEditorPreviewCss } from './daniel-tyack-css'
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

export async function DanielTyackPublicPage({ spaceId, slug, page, siteBase }: { spaceId: string; slug: string; page: DanielTyackPage; siteBase: string }) {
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
    <DanielTyackSite page={page} slug={slug} siteBase={siteBase} origin={origin} events={events} />
  </div>
}

const META: Record<DanielTyackPage, { title: string; description: string }> = {
  home: { title: 'Daniel Tyack · Founder, healer, maker', description: 'Daniel Tyack runs Frequency, leads breathwork and designs by hand in North County San Diego.' },
  frequency: { title: 'Frequency | Daniel Tyack', description: 'Frequency is a local community in North County San Diego for meeting in person and keeping in touch. The beta is open now.' },
  healer: { title: 'Healer | Daniel Tyack', description: 'Breathwork, sits and plain conversation with Daniel Tyack, one to one or in a small group, in North County San Diego or online.' },
  maker: { title: 'Maker | Daniel Tyack', description: 'Brand identity, interiors and custom furniture by Daniel Tyack for healers, studios and small businesses.' },
  media: { title: 'Media kit | Daniel Tyack', description: 'Bio, photos and talk topics for hosts and journalists booking Daniel Tyack.' },
  about: { title: 'About | Daniel Tyack', description: 'Skater, builder, healer, founder. How Daniel Tyack’s work connects.' },
  contact: { title: 'Contact | Daniel Tyack', description: 'Send Daniel Tyack a note about Frequency, a session, a project, or speaking and press.' },
}

/** Title and description for a kit page; siteMetadata adds the canonical and share card it already builds. */
export function danielTyackMeta(page: DanielTyackPage): { title: string; description: string } {
  return META[page]
}
