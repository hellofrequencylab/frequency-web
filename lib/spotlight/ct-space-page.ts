import type { Space } from '@/lib/spaces/types'
import type { MwEvent } from '@/lib/sites/menswork-data'
import { mayWearTheme, readSiteStyle } from '@/lib/theme/site-style'

// THE CELESTIAL TABLE SPOTLIGHT CONTENT. The export's Spotlight template (components/spotlight/celestial-table-spotlight-kit.ts)
// names its doors `ct:<door>`; this says where each opens for the Space `celestial-table`. On the website the doors open its
// own sections (the wheel, the evening, the questions); without one they open the Space. A seat opens the next live feast
// (else the Space's events), Join the year the memberships page, Host the Starter, Moon notes the Space page.

export interface CtSpotlightContent {
  doors: Record<string, string>
  /** The Space's real upcoming feasts (the website's own read), for the next feast and Calendar first. */
  events: MwEvent[]
  origin: string
}

/** The Celestial Table Spotlight for this Space, or null when the Space does not wear (or may not wear) the theme. */
export function ctSpacePage(space: Pick<Space, 'slug' | 'preferences'>, appOrigin: string, siteUrl: string, events: MwEvent[] = []): CtSpotlightContent | null {
  if (readSiteStyle(space.preferences).theme !== 'celestial-table' || !mayWearTheme('celestial-table', space.slug)) return null
  const spacePage = `${appOrigin}/spaces/${space.slug}`
  const site = siteUrl.replace(/\/$/, '')
  const onSite = !site.includes('/spaces/')
  const section = (id: string, off: string) => (onSite ? `${site}/#${id}` : off)
  const next = events.slice().sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0]
  return {
    doors: {
      home: onSite ? site : spacePage,
      seat: next ? `${appOrigin}/events/${next.slug}` : `${spacePage}/events`,
      feasts: section('wheel', `${spacePage}/events`),
      evening: section('how', spacePage),
      questions: section('questions', spacePage),
      join: `${spacePage}/memberships`,
      host: `${appOrigin}/circles/starter/celestial-table`,
      notes: spacePage,
    },
    events,
    origin: appOrigin,
  }
}
