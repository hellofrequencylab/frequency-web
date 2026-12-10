import type { Space } from '@/lib/spaces/types'
import { mayWearTheme, readSiteStyle } from '@/lib/theme/site-style'
import { SITE_CONTACT_SLUG, siteServesContactPage } from '@/lib/sites/house-theme'

// THE HEARTS ON FIRE SPOTLIGHT CONTENT (LIVE-3403). The export's Spotlight template (components/spotlight/hearts-on-fire-
// spotlight-kit.ts) names its doors `hof:<door>`; this says where each opens for the Space `heart-on-fire`. On the website
// the doors open its own pages (Circles, The year); without one they open the Space. Start opens the Hearts on Fire
// Starter, Visit the home Circle. Calendar first draws only the Space's real upcoming gatherings, by date: no set time
// is published for a Program Circle (owner 2026-12-09).

export interface HofSpotlightEvent { title: string; href: string; startsAt: string; town: string | null }

export interface HofSpotlightContent {
  doors: Record<string, string>
  events: HofSpotlightEvent[]
}

/** The Hearts on Fire Spotlight for this Space, or null when the Space does not wear (or may not wear) the theme. */
export function hofSpacePage(
  space: Pick<Space, 'slug' | 'preferences'>,
  appOrigin: string,
  siteUrl: string,
  events: HofSpotlightEvent[] = [],
): HofSpotlightContent | null {
  if (readSiteStyle(space.preferences).theme !== 'hearts-on-fire' || !mayWearTheme('hearts-on-fire', space.slug)) return null
  const spacePage = `${appOrigin}/spaces/${space.slug}`
  const site = siteUrl.replace(/\/$/, '')
  const onSite = !site.includes('/spaces/')
  const page = (p: string, off: string) => (onSite ? `${site}/${p}` : off)
  return {
    doors: {
      home: onSite ? site : spacePage,
      // With nothing on the calendar, What's happening opens the year (every circle is on the same module), never an empty page.
      events: events.length ? `${spacePage}/events` : page('the-year', spacePage),
      circles: page('circles', spacePage),
      year: page('the-year', spacePage),
      start: `${appOrigin}/circles/starter/hearts-on-fire`,
      ask: onSite && siteServesContactPage(space.preferences) ? `${site}/${SITE_CONTACT_SLUG}` : spacePage,
      visit: `${appOrigin}/circles/heart-on-fire`,
    },
    events,
  }
}
