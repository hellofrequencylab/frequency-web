import type { Space } from '@/lib/spaces/types'
import { mayWearTheme, readSiteStyle } from '@/lib/theme/site-style'

// THE CO-WORK SPOTLIGHT CONTENT (LIVE-4284). Co-Work's six looks are Meld's (components/spotlight/meld-spotlight-kit.ts) with the
// Space's own name, logo and tagline in place of Meld's, so this says who the Space is and where each door opens. With a live
// website the doors open its kit pages (Find a table, Ways to meet, Join free, Host); without one they open the Space.
// Calendar first draws only the Space's real upcoming gatherings, by date.

export interface CoworkSpotlightEvent { title: string; href: string; startsAt: string; town: string | null }

export interface CoworkSpotlightContent {
  name: string
  tagline: string | null
  logo: string | null
  doors: Record<string, string>
  events: CoworkSpotlightEvent[]
}

/** The Co-Work Spotlight for this Space, or null when the Space does not wear (or may not wear) the theme. */
export function coworkSpacePage(
  space: Pick<Space, 'slug' | 'preferences' | 'name' | 'brandName' | 'brandLogoUrl'>,
  tagline: string | null,
  appOrigin: string,
  siteUrl: string,
  events: CoworkSpotlightEvent[] = [],
): CoworkSpotlightContent | null {
  if (readSiteStyle(space.preferences).theme !== 'cowork' || !mayWearTheme('cowork', space.slug)) return null
  const spacePage = `${appOrigin}/spaces/${space.slug}`
  const site = siteUrl.replace(/\/$/, '')
  const onSite = !site.includes('/spaces/')
  const page = (p: string) => (onSite ? `${site}/${p}` : spacePage)
  return {
    name: space.brandName?.trim() || space.name,
    tagline: tagline?.trim() || null,
    logo: space.brandLogoUrl?.trim() || null,
    doors: {
      home: onSite ? site : spacePage,
      find: page('find'),
      ways: page('ways'),
      join: page('join'),
      host: page('host'),
      start: page('host'),
      ask: onSite ? `${site}/find#ask` : spacePage,
    },
    events,
  }
}
