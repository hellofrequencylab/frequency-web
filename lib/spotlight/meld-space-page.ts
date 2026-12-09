import type { Space } from '@/lib/spaces/types'
import { mayWearTheme, readSiteStyle } from '@/lib/theme/site-style'

// THE MELD SPOTLIGHT CONTENT (LIVE-3384). The export's Spotlight template (components/spotlight/meld-spotlight-kit.ts) names
// its doors as `meld:<door>`; this says where each opens for the Space `meld`. On the website the doors open its own pages
// (Find a Circle, Ways to meet, Join, Host); without one they open the Space. Start opens the Meld Starter, Ask the Meld
// Channel. Calendar first draws only the Space's real upcoming gatherings, by date: Meld shows no set time (owner 2026-12-09).

export interface MeldSpotlightEvent { title: string; href: string; startsAt: string; town: string | null }

export interface MeldSpotlightContent {
  doors: Record<string, string>
  events: MeldSpotlightEvent[]
}

/** The Meld Spotlight for this Space, or null when the Space does not wear (or may not wear) the theme. */
export function meldSpacePage(
  space: Pick<Space, 'slug' | 'preferences'>,
  appOrigin: string,
  siteUrl: string,
  events: MeldSpotlightEvent[] = [],
): MeldSpotlightContent | null {
  if (readSiteStyle(space.preferences).theme !== 'meld' || !mayWearTheme('meld', space.slug)) return null
  const spacePage = `${appOrigin}/spaces/${space.slug}`
  const site = siteUrl.replace(/\/$/, '')
  const onSite = !site.includes('/spaces/')
  const page = (p: string) => (onSite ? `${site}/${p}` : spacePage)
  return {
    doors: {
      home: onSite ? site : spacePage,
      find: page('find'),
      ways: page('ways'),
      join: page('join'),
      host: page('host'),
      start: `${appOrigin}/circles/starter/meld`,
      ask: `${appOrigin}/channels/meld-community-cowork`,
    },
    events,
  }
}
