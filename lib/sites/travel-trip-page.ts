// ONE PAGE PER TRIP ON A TRAVEL WEBSITE (LIVE-4910). PURE: no React, no Next, no Supabase.
// A hosted site serves `/events/<slug>` as an item page (LIVE-3879). On a Travel site that has the kit's "The trip" page, that
// address draws the trip page instead, about the trip in the address: its hero, facts, rooms, deposit and book bar. Anything
// else keeps the site's plain event page: a site with no trip page, a theme other than Travel, and an event that is not one of
// this Space's upcoming trips (another host's, cancelled, unpublished or past). An unknown slug still 404s there.

/** The kit's "The trip" page slug (lib/sites/kits/travel-variants.ts). */
export const TRAVEL_TRIP_PAGE = 'trip'

/** The slug of the trip `/events/<eventSlug>` should be drawn as, or null for the plain event page. `upcoming` are the Space's
 *  own upcoming trips (published, not cancelled), as the Space page reads them. */
export function travelTripFocus(input: {
  theme: string | null | undefined
  pages: readonly { slug: string }[] | null | undefined
  eventSlug: string | null | undefined
  upcoming: readonly { slug?: string | null; isCancelled?: boolean }[]
}): string | null {
  const { theme, pages, eventSlug, upcoming } = input
  if (theme !== 'travel' || !eventSlug) return null
  if (!pages?.some((p) => p.slug === TRAVEL_TRIP_PAGE)) return null
  return upcoming.some((e) => e.slug === eventSlug && !e.isCancelled) ? eventSlug : null
}

/** Does this site draw a trip's own page at `/events/<slug>`? True when the links hang off the site's own host (siteBase `` on the
 *  site, or its absolute address from off it) and it has the trip page: item pages are only served on the site's host, so a trip
 *  card then links to the site's own trip page and not to Frequency's event page. */
export function siteDrawsTripPages(links: { siteBase: string; pages: readonly string[] } | undefined | null): boolean {
  return !!links && (links.siteBase === '' || /^https?:\/\//.test(links.siteBase)) && links.pages.includes(TRAVEL_TRIP_PAGE)
}

/** Where a trip card goes: the site's own trip page when the site draws one, else `fallback` (Frequency's event page). */
export function tripPageHref(slug: string, links: { siteBase: string; pages: readonly string[] } | undefined | null, fallback: string | null): string | null {
  return siteDrawsTripPages(links) ? `${links!.siteBase}/events/${slug}` : fallback
}
