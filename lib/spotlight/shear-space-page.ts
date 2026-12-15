import type { Space } from '@/lib/spaces/types'
import { mayWearTheme, readSiteStyle } from '@/lib/theme/site-style'

// THE SHEAR SPOTLIGHT CONTENT. The design system's Spotlight (components/spotlight/shear-kit-layouts.tsx) names its doors; this
// says where each opens for the Space `shearkarma`. On the website the doors open its own pages (Salon, Memberships, Gatherings,
// The Collective, Visit); without one they open the Space. Book always opens the Space's booking page. Calendar first and the
// next-up ticket draw only the Space's real upcoming gatherings; with none, the ticket is left out and the calendar says so.

export interface ShearSpotlightEvent { title: string; href: string; startsAt: string; place: string | null }

export interface ShearSpotlightContent {
  name: string
  tagline: string
  doors: Record<'home' | 'book' | 'salon' | 'memberships' | 'gifts' | 'gatherings' | 'collective' | 'visit', string>
  events: ShearSpotlightEvent[]
}

/** The Shear Spotlight for this Space, or null when the Space does not wear (or may not wear) the theme. */
export function shearSpacePage(
  space: Pick<Space, 'slug' | 'name' | 'preferences'>,
  tagline: string | null,
  appOrigin: string,
  siteUrl: string,
  events: ShearSpotlightEvent[] = [],
): ShearSpotlightContent | null {
  if (readSiteStyle(space.preferences).theme !== 'shear' || !mayWearTheme('shear', space.slug)) return null
  const spacePage = `${appOrigin}/spaces/${space.slug}`
  const site = siteUrl.replace(/\/$/, '')
  const onSite = !site.includes('/spaces/')
  const page = (p: string, off: string) => (onSite ? `${site}/${p}` : off)
  return {
    name: space.name,
    tagline: tagline?.trim() || 'A non-toxic salon, spa and healing house.',
    doors: {
      home: onSite ? site : spacePage,
      book: `${spacePage}/book`,
      salon: page('salon', `${spacePage}/book`),
      memberships: page('memberships', `${spacePage}/memberships`),
      gifts: page('memberships', `${spacePage}/memberships`),
      // With nothing on the calendar, Gatherings opens the site's page (it says what is coming), never an empty events page.
      gatherings: events.length ? `${spacePage}/events` : page('gatherings', spacePage),
      collective: page('collective', spacePage),
      visit: page('visit', spacePage),
    },
    events: events.slice().sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
  }
}
