import type { Space } from '@/lib/spaces/types'
import { mayWearTheme, readSiteStyle } from '@/lib/theme/site-style'

// THE BOUTIQUE SPOTLIGHT CONTENT. The theme's Spotlight (components/spotlight/boutique-kit-layouts.tsx, Shear's six looks made public)
// names its doors; this says where each opens for a Space that wears Boutique. On the website the doors open the kit's own pages
// (Salon, Memberships, Events, Team, Visit); without a website they open the Space. Book always opens the Space's booking page.
// Calendar first and the next-up ticket draw only the Space's real upcoming events; with none, the ticket is left out and the
// calendar says so.

interface BoutiqueSpotlightEvent { title: string; href: string; startsAt: string; place: string | null }

export interface BoutiqueSpotlightContent {
  name: string
  tagline: string
  /** The Space's own logo, drawn in the ringed chip; null draws its initial in the display face. */
  logo: string | null
  doors: Record<'home' | 'book' | 'salon' | 'memberships' | 'gifts' | 'events' | 'team' | 'visit', string>
  events: BoutiqueSpotlightEvent[]
}

/** The Boutique Spotlight for this Space, or null when the Space does not wear (or may not wear) the theme. */
export function boutiqueSpacePage(
  space: Pick<Space, 'slug' | 'name' | 'preferences'> & { brandLogoUrl?: string | null },
  tagline: string | null,
  appOrigin: string,
  siteUrl: string,
  events: BoutiqueSpotlightEvent[] = [],
): BoutiqueSpotlightContent | null {
  if (readSiteStyle(space.preferences).theme !== 'boutique' || !mayWearTheme('boutique', space.slug)) return null
  const spacePage = `${appOrigin}/spaces/${space.slug}`
  const site = siteUrl.replace(/\/$/, '')
  const onSite = !site.includes('/spaces/')
  const page = (p: string, off: string) => (onSite ? `${site}/${p}` : off)
  return {
    name: space.name,
    tagline: tagline?.trim() || 'Salon, spa and wellness, under one roof.',
    logo: space.brandLogoUrl?.trim() || null,
    doors: {
      home: onSite ? site : spacePage,
      book: `${spacePage}/book`,
      salon: page('salon', `${spacePage}/book`),
      memberships: page('memberships', `${spacePage}/memberships`),
      gifts: page('memberships', `${spacePage}/memberships`),
      // With nothing on the calendar, Events opens the site's page (it says what is coming), never an empty events page.
      events: events.length ? `${spacePage}/events` : page('events', spacePage),
      team: page('team', spacePage),
      visit: page('visit', spacePage),
    },
    events: events.slice().sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
  }
}
