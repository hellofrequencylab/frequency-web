// City landing pages (GE11-2), and since 2026-10-14 the ONE town template: /discover/places/<slug>
// merged in here (301). A city that has crossed the density threshold (see _data.ts) is the rich,
// indexable landing page. Any other town with a public Circle or upcoming Event (_towns.ts, the old
// places reader) still renders, and is indexed only above the local index floor (LIVE-807), so the
// merge never advertises a thin page and never 404s a town the old URL used to serve.
// City-level content only (never a neighborhood/street/venue/geo). Real canonical,
// answer-first copy, breadcrumb + CollectionPage + ItemList JSON-LD. Voice locked:
// plain, concrete, no narrated feelings, no health claims, no em dashes.
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getDensityCity, listDensityCities, cityFromSlug } from '../_data'
import { getCityHub } from '../_towns'
import { meetsIndexFloor } from '@/lib/seo/index-floor'
import { getCityCategoryHubs, cityRegion } from '@/app/discover/events/_data'
import { JsonLd } from '@/components/json-ld'
import { breadcrumbSchema, circleListSchema, cityEventListSchema, spaceListSchema } from '@/lib/jsonld'
import { FOUNDING_CITIES, OG_SITE, SITE_NAME, SITE_URL } from '@/lib/site'
import { dayInZone, HOME_TZ } from '@/lib/time/zone'
import { FrequencyTown } from '@/components/frequency/site/pages/discover/frequency-discover-places'

export const revalidate = 3600

// Pre-render the cities above the density threshold. New cities cross the gate
// and join the set on revalidate; a below-threshold slug renders on demand from the
// towns reader (noindex below the floor) and 404s only when the town has nothing public.
export async function generateStaticParams() {
  // `.catch(() => [])` matches every sibling detail route (LIVE-011): a params read that fails
  // degrades to on-demand rendering instead of ending the export. These two city routes were the
  // only ones in app/discover missing it (LIVE-084).
  const cities = await listDensityCities().catch(() => [])
  return cities.map((c) => ({ citySlug: c.slug }))
}

/** The town behind a slug: the density-gated city when it has earned one, else any town with something
 *  public to show (the merged /discover/places reader), else null. `indexable` is the robots rule. */
async function resolveTown(slug: string) {
  const dense = await getDensityCity(slug)
  if (dense) return { hub: dense, indexable: true }
  const town = await getCityHub(slug).catch(() => null)
  if (!town) {
    // A FOUNDING TOWN IS NEVER A 404 (LIVE-3632). /north-county-san-diego links every founding town here, and a town
    // with nothing listed this week (Cardiff, Leucadia, Del Mar, San Marcos, Escondido on 2026-12-11) 404'd from that
    // page's own cards and its JSON-LD. It renders with its empty states and the Start one note, noindex.
    // FOUNDING_CITIES is the list /north-county-san-diego draws its town cards from (lib/marketing/north-county.ts).
    const founding = FOUNDING_CITIES.find((name) => name.toLowerCase().replace(/\s+/g, '-') === slug.toLowerCase())
    if (!founding) return null
    return { hub: { city: founding, slug: slug.toLowerCase(), circles: [], events: [], spaces: [] }, indexable: false }
  }
  return { hub: town, indexable: meetsIndexFloor({ upcomingEvents: town.events.length, activeSpaces: town.spaces.length }) }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ citySlug: string }>
}): Promise<Metadata> {
  const { citySlug } = await params
  const town = await resolveTown(citySlug)
  const hub = town?.hub ?? null
  const city = hub?.city ?? cityFromSlug(citySlug)
  const title = `Find your people in ${city}`
  const description = hub
    ? `Local Circles and real-world events in ${city} on Frequency. ${hub.circles.length} ${
        hub.circles.length === 1 ? 'Circle' : 'Circles'
      } and ${hub.events.length} upcoming ${
        hub.events.length === 1 ? 'event' : 'events'
      } near you. Free to join. Show up in person.`
    : `Local Circles and real-world events in ${city} on Frequency.`
  const canonical = `/discover/cities/${citySlug}`
  return {
    title,
    description,
    alternates: { canonical },
    // A town below the density gate AND the local index floor still renders for a visitor with the
    // link; it just is not advertised as a landing page. An unknown town 404s.
    ...(town?.indexable ? {} : { robots: { index: false, follow: true } }),
    openGraph: {
      ...OG_SITE,
      title: `${title} · ${SITE_NAME}`,
      description,
      url: canonical,
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} · ${SITE_NAME}`,
      description,
    },
  }
}

export default async function DiscoverCityPage({
  params,
}: {
  params: Promise<{ citySlug: string }>
}) {
  const { citySlug } = await params
  const town = await resolveTown(citySlug)
  if (!town) notFound()
  const hub = town.hub

  const { city, circles, events, spaces } = hub
  const canonical = `/discover/cities/${citySlug}`
  // Fail-safe: the hubs are a courtesy row, never a reason this page does not render.
  const hubs = await getCityCategoryHubs()
    .then((all) => all.filter((h) => h.citySlug === citySlug.toLowerCase()))
    .catch(() => [])
  // The state and country the city's events name, so the Place is Vista, CA and not any Vista.
  const { region, country } = cityRegion(hubs.flatMap((h) => h.events))
  // The Event nodes need each event's own zone and city-level place. `events` comes from the
  // public_events RPC, which projects neither `time_zone` nor region/country, so without this every
  // startDate fell back to the community zone and every Place lost its state. The hub rows already
  // carry the privacy-safe columns (city / region / country, never a venue), so merge them by id.
  // An event with no hub row keeps the old fallback; the city field stays the one the page lists.
  const enrichedById = new Map(hubs.flatMap((h) => h.events).map((e) => [e.id, e]))
  const schemaEvents = events.map((e) => {
    const x = enrichedById.get(e.id)
    return x
      ? { ...e, time_zone: x.time_zone, region: x.region, country: x.country, attendance_mode: x.attendance_mode, is_cancelled: x.is_cancelled, currency: x.currency }
      : e
  })

  const schema = (
      <JsonLd
        data={[
          breadcrumbSchema([
            { name: 'Discover', path: '/discover' },
            { name: 'Cities', path: '/discover/cities' },
            { name: city, path: canonical },
          ]),
          {
            '@context': 'https://schema.org',
            '@type': 'CollectionPage',
            name: `Find your people in ${city}`,
            url: `${SITE_URL}${canonical}`,
            about: {
              '@type': 'Place',
              name: city,
              address: {
                '@type': 'PostalAddress',
                addressLocality: city,
                ...(region ? { addressRegion: region } : {}),
                ...(country ? { addressCountry: country } : {}),
              },
            },
          },
          circles.length > 0 && circleListSchema(circles, `Circles in ${city}`),
          events.length > 0 && cityEventListSchema(schemaEvents, `Upcoming events in ${city}`),
          spaces.length > 0 && spaceListSchema(spaces, `Local Spaces in ${city}`),
        ].filter(Boolean)}
      />
  )
  return (
    <>
      {schema}
      <FrequencyTown
        city={city}
        base={{ href: '/discover/cities', label: 'Cities' }}
        circles={circles}
        events={events}
        spaces={spaces}
        types={hubs.map((h) => ({
          href: `/discover/events/in/${h.citySlug}/${h.category.slug}`,
          label: h.category.label,
          count: h.events.length,
        }))}
        startOne
        today={dayInZone(new Date(), HOME_TZ)}
      />
    </>
  )
}
