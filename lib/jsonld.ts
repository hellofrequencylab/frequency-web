// ── JSON-LD structured data (AEO) ─────────────────────────────────────────────
// Schema.org builders for answer-engine / rich-result eligibility. Everything
// here respects the same privacy contract as the rest of /discover: Event
// location is CITY-LEVEL ONLY (addressLocality), never a precise venue. When a
// city isn't known we describe the location generically rather than leak it.

import { SITE_URL, SITE_NAME, SITE_DESCRIPTION, SITE_TAGLINE, SITE_OG_IMAGE, FOUNDING_CITIES, ORG_LEGAL_NAME, CONTACT_EMAIL } from '@/lib/site'
import { eventIsoWithOffset } from '@/lib/time/zone'
import { parseVenueLine } from '@/lib/events/venue-line'
import type { PublicCircle, PublicEvent, TopicalChannel } from '@/lib/discover'
import type { JourneyPlan, JourneyPlanItem } from '@/lib/journey-plans'

const abs = (path: string) => `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`
/** An image or link a row supplies: kept as is when it is already absolute, made absolute on the
 *  site origin when it is root-relative (a kit logo such as `/sites/mindless/avatar.png`). A
 *  structured-data URL must be absolute; a relative one is dropped or misread by validators and
 *  answer engines (SCAN-1300, production crawl 2026-11-19: 20 Space pages emitted relative logos). */
export const absUrl = (src: string, origin: string = SITE_URL) =>
  /^https?:\/\//i.test(src) ? src : src.startsWith('//') ? `https:${src}` : `${origin.replace(/\/$/, '')}${src.startsWith('/') ? src : `/${src}`}`

// Stable entity URIs so search + answer engines resolve one Frequency Organization and one WebSite
// node across every page, and can cite the WebSite back to its publisher (AIO entity resolution,
// CONTENT-VOICE §8). Fragment @ids on the apex, the schema.org-recommended pattern.
const ORG_ID = `${SITE_URL}/#organization`
const WEBSITE_ID = `${SITE_URL}/#website`

// ── Site-wide ─────────────────────────────────────────────────────────────────

// The site-wide Organization node (emitted once in the root layout). Optional
// enrichment is ADDITIVE and backward-compatible: existing callers keep the lean
// node, while passing `sameAs` (canonical social/entity profiles) and/or
// `foundingLocation` (the city the community is rooted in) gives answer engines
// the extra identity edges they use to resolve "Frequency" as a real entity in
// the knowledge graph, a primary AIO lever (CONTENT-VOICE §8). No precise
// address is ever emitted: foundingLocation is a city-level Place only.
export function organizationSchema(opts?: {
  /** Canonical profiles for entity disambiguation (e.g. social URLs). */
  sameAs?: string[]
  /** City the community is rooted in (city-level Place, never a street). */
  foundingLocation?: string | null
}) {
  const sameAs = opts?.sameAs?.filter(Boolean) ?? []
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': ORG_ID,
    name: SITE_NAME,
    legalName: ORG_LEGAL_NAME,
    alternateName: 'frequencylocal.com',
    // "Community Collective" is the locked descriptor for the whole platform (NAMING.md, ADR-811); the
    // slogan carries it as an entity attribute so an answer engine resolves Frequency by its positioning.
    slogan: SITE_TAGLINE,
    url: SITE_URL,
    logo: abs('/icons/icon-512.png'),
    description: SITE_DESCRIPTION,
    email: CONTACT_EMAIL,
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer support',
      email: CONTACT_EMAIL,
      areaServed: 'US',
      availableLanguage: 'English',
    },
    ...(sameAs.length ? { sameAs } : {}),
    ...(opts?.foundingLocation
      ? {
          areaServed: [
            { '@type': 'AdministrativeArea', name: opts.foundingLocation },
            ...FOUNDING_CITIES.map((name) => ({ '@type': 'City', name })),
          ],
          foundingLocation: {
            '@type': 'Place',
            name: opts.foundingLocation,
            // City-level only, never a street: Frequency is a service-area organization with no public storefront.
            // The named region stands in for the locality until a public city and postal code are chosen.
            address: { '@type': 'PostalAddress', addressLocality: opts.foundingLocation, addressRegion: 'CA', addressCountry: 'US' },
          },
        }
      : {}),
  }
}

export function websiteSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    name: SITE_NAME,
    url: SITE_URL,
    description: SITE_DESCRIPTION,
    inLanguage: 'en-US',
    // Tie the site back to its publisher entity so the WebSite and Organization resolve as one thing in
    // the knowledge graph (a primary AIO lever); references the Organization node emitted in the root layout.
    publisher: { '@id': ORG_ID },
  }
}

// ── WebPage (a landing page, not an article) ──────────────────────────────────
// The page node for a coded marketing page: a landing page is a WebPage that is part of the one
// WebSite, never an Article headlined by its hero line (SCAN-802). Every field is read from what the
// page shows (its h1 and lede); nothing is dated, rated or counted, because a landing page has none
// of those facts to state. Used by the Frequency design's coded pages (lib/seo/frequency-pages.ts).

export function webPageSchema(page: {
  /** The page's canonical path. Becomes the node's url and @id. */
  path: string
  /** The page's name: what its <title> calls it. */
  name: string
  /** The visible h1, as plain text. */
  headline?: string | null
  /** The visible lede, as plain text. */
  description: string
  /** One or more image URLs (absolute, or root-relative). */
  image?: string | string[] | null
  /** WebPage (default), or a more specific page type the content really is. */
  type?: 'WebPage' | 'CollectionPage' | 'AboutPage'
}) {
  const images = page.image
    ? (Array.isArray(page.image) ? page.image : [page.image]).map((src) => (src.startsWith('http') ? src : abs(src)))
    : undefined
  return {
    '@context': 'https://schema.org',
    '@type': page.type ?? 'WebPage',
    '@id': abs(page.path),
    url: abs(page.path),
    name: page.name,
    ...(page.headline ? { headline: page.headline } : {}),
    description: page.description,
    inLanguage: 'en-US',
    isPartOf: { '@id': WEBSITE_ID },
    publisher: { '@id': ORG_ID },
    ...(images && images.length ? { primaryImageOfPage: { '@type': 'ImageObject', url: images[0] }, image: images } : {}),
  }
}

// ── Breadcrumbs ───────────────────────────────────────────────────────────────

export function breadcrumbSchema(items: { name: string; path: string }[]) {
  // The visible trail always starts at Home, so the markup does too (site audit 2026-10-22, finding 11).
  const trail = items.length === 0 || items[0].path === '/' ? items : [{ name: 'Home', path: '/' }, ...items]
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: abs(item.path),
    })),
  }
}

// ── Site navigation (the footer's index) ─────────────────────────────────────

/** The footer's index as SiteNavigationElement nodes, which is how a crawler or an answer engine learns the
 *  site's main sections and what each is called. One node per distinct URL, in footer order, so the markup
 *  can never name a link the page does not draw (LIVE-1030). A mailto or a bare hash is not a page: dropped. */
export function siteNavigationSchema(columns: readonly { title: string; links: readonly { label: string; href: string }[] }[]) {
  const seen = new Set<string>()
  const elements: object[] = []
  for (const col of columns) {
    for (const l of col.links) {
      if (!l.href.startsWith('/') || seen.has(l.href)) continue
      seen.add(l.href)
      elements.push({ '@type': 'SiteNavigationElement', name: l.label, url: abs(l.href), isPartOf: { '@id': WEBSITE_ID } })
    }
  }
  return { '@context': 'https://schema.org', '@graph': elements }
}

// ── Event ─────────────────────────────────────────────────────────────────────
// City-level location by default (addressLocality + city-level region/country, ADR-186). The exact
// venue (name, street, postal code, geo point) is published ONLY when the caller passes it AND the
// host has positively left the address visible (`hide_address === false`), per ADR-1743, which
// amends ADR-186 / ADR-825 / ADR-1189 for this one surface. Google requires `location` and `startDate`.
// For online events we emit a schema.org VirtualLocation pointing at the PUBLIC
// event page (never the members-only join link). Optional B1 enrichment
// (attendance_mode / is_cancelled / category / region / country) drives
// eventAttendanceMode + eventStatus + a richer Place; without it we fall back to
// today's "scheduled, offline" defaults so existing callers keep working.

// The fields layered onto a PublicEvent by app/discover/events/_data.ts. Kept
// structurally typed (not imported) so lib/jsonld stays dependency-light.
type EventSchemaEnrichment = {
  /** The event's IANA zone (`events.time_zone`, not null, default 'America/Los_Angeles').
   *
   *  🔴 REQUIRED FOR A CORRECT `startDate`, and absent is a fallback rather than an omission.
   *  `events.starts_at` stores the WALL CLOCK as UTC parts, so publishing it raw tells every
   *  search and answer engine the local time is a UTC instant — seven or eight hours early in
   *  North America. Measured on production 2026-08-25 (SCAN-207): a 6:30pm Pacific event was
   *  published as `2026-08-27T18:30:00Z`, which reads as 11:30am. Absent or null falls back to the
   *  community zone, the same direction `resolveZone` fails in. */
  time_zone?: string | null
  /** The host-uploaded cover as a PUBLIC URL (`getPublicUrl` on the event-media bucket, the same
   *  construction the image sitemap uses), or null/absent when the row has no cover. Never a signed
   *  URL: a signed URL expires, and an advertised image that is not there is LIVE-205 on a timer. */
  cover_url?: string | null
  attendance_mode?: 'in_person' | 'online' | 'hybrid' | null
  /** The networked Space hosting the event (SCAN-1272). Becomes the `organizer` when the event has
   *  no Circle. The caller resolves it inside the public discovery boundary; absent means none. */
  host_space?: { slug: string; name: string } | null
  /** The PERSON hosting the event (`events.host_id`), resolved by lib/events/host-person.ts
   *  (SCAN-1563). Becomes the `performer` always, and the `organizer` when no Circle or Space is
   *  named. `handle` is set ONLY when that person's organizer page
   *  (/discover/events/organizer/<handle>) is a listed page; otherwise the node is a name alone.
   *  Absent or null means no person host is known, and nothing is emitted for one. */
  host_person?: { name: string; handle?: string | null } | null
  /** The organizer an unclaimed listing names (`events.organizer_name`, SCAN-1566), shown on the
   *  page already. The organizer of last resort: a name alone, after Circle, Space and person. */
  organizer_name?: string | null
  is_cancelled?: boolean | null
  category?: string | null
  region?: string | null
  country?: string | null
  /** The cheapest ACTIVE ticket tier's effective price in cents, from the tier authority
   *  (`event_ticket_types`, via lib/commerce/ticket-projection.ticketFromPriceCents).
   *
   *  THREE-STATE, and the distinction matters: `undefined` means "no tier data supplied" and
   *  falls back to `events.price_cents`; `null` means "this event IS tiered and every active
   *  tier is free"; a number is the from-price. A plain `??` would collapse the middle case
   *  back onto `price_cents` and re-introduce the bug this field exists to fix. */
  ticket_from_cents?: number | null
  /** ISO 4217, lower- or upper-case, as stored. `events.currency` is a real per-event column
   *  (text, DEFAULT 'usd') that this schema hardcoded to USD for every event on earth — a
   *  published price in the wrong denomination, which is worse than no price. Absent or null
   *  falls back to 'usd', matching the column default rather than inventing one. */
  currency?: string | null
  /** Is the event genuinely unbuyable? THREE-STATE, for the same reason `ticket_from_cents` is:
   *  `undefined` means "the caller could not determine this" and leaves availability on the
   *  is_cancelled-only rule, while `false` positively asserts seats remain.
   *
   *  Capacity is NOT readable from this module. It lives in two places — `events.capacity`
   *  against the confirmed-RSVP count (lib/events/capacity), and the per-tier `quantity`/`sold`
   *  pair (lib/commerce/ticket-projection.ticketsSoldOut) — and only a caller that already holds
   *  one can answer without buying a round trip on an SEO-critical page. So the caller decides
   *  and this publishes; it never guesses `false` and calls that a fact. */
  is_sold_out?: boolean | null
  /** Can the person Stripe would pay actually receive this money? THREE-STATE, for the same reason
   *  `is_sold_out` is: `undefined` means "the caller could not determine this" and the Offer is
   *  published as before, while an explicit `false` means "nobody can be paid for this event" and
   *  the Offer is OMITTED ENTIRELY.
   *
   *  🔴 A PRICE IN STRUCTURED DATA IS THE SAME PROMISE AS A PRICE ON THE PAGE, and it reaches
   *  further: an Offer is what puts "$55" in a Google rich result and in an answer engine's reply,
   *  read by people who never open the page. OWN-074 measured a live event doing exactly that --
   *  priced, indexed, and unbuyable, because its host has no Connect account. The page itself now
   *  withholds the price in that state (lib/events/ticket-eligibility.buyerMaySeePrice), so
   *  publishing one here would ALSO be the page-vs-schema contradiction the availability note
   *  below exists to prevent, with the schema as the one telling the lie.
   *
   *  NOT `SoldOut`, which is a different and equally false claim (there are seats; there is no way
   *  to pay for them), and not a `0.00` price, which reads as free. Saying nothing is the only
   *  honest option this vocabulary offers. The caller decides; this publishes. */
  payouts_ready?: boolean | null
  /** The host's "hide the address until registration" flag (`events.hide_address`, ADR-825).
   *  THREE-STATE, and only an explicit `false` publishes the venue below: `undefined` means the
   *  caller did not read the flag, and an unread privacy flag is treated as set. */
  hide_address?: boolean | null
  /** The exact venue (ADR-1743). Read with the service role by lib/events/public-venue.ts, which
   *  already drops it for a hidden-address event; this builder checks `hide_address` again so a
   *  caller that forgets cannot publish it. Blank parts are omitted, never emitted as "". */
  venue?: EventVenue | null
}

/** The exact-venue half of an Event's Place (ADR-1743). Every part optional. */
export interface EventVenue {
  /** The host's free-text venue line (events.location), used when the parts are empty (SCAN-867). */
  location?: string | null
  name?: string | null
  street?: string | null
  postal_code?: string | null
  lat?: number | null
  lng?: number | null
}

const clean = (v: string | null | undefined): string | null => {
  const t = typeof v === 'string' ? v.trim() : ''
  return t ? t : null
}

/** The venue parts an Event may publish, or null when it may publish none. The privacy rule lives
 *  here, in one place: no venue unless `hide_address` is explicitly false. Geo needs BOTH
 *  coordinates, finite and in range; a half point is no point. */
export function publishableVenue(
  hideAddress: boolean | null | undefined,
  venue: EventVenue | null | undefined,
): { name: string | null; street: string | null; postal: string | null; geo: { lat: number; lng: number } | null } | null {
  if (hideAddress !== false || !venue) return null
  const name = clean(venue.name)
  const street = clean(venue.street)
  const postal = clean(venue.postal_code)
  const lat = venue.lat
  const lng = venue.lng
  const geo =
    typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng) &&
    Math.abs(lat) <= 90 && Math.abs(lng) <= 180
      ? { lat, lng }
      : null
  if (!name && !street && !postal && !geo) return null
  return { name, street, postal, geo }
}

const ATTENDANCE_MODE_URL: Record<'in_person' | 'online' | 'hybrid', string> = {
  in_person: 'https://schema.org/OfflineEventAttendanceMode',
  online: 'https://schema.org/OnlineEventAttendanceMode',
  hybrid: 'https://schema.org/MixedEventAttendanceMode',
}

/**
 * SCAN-1563: 13 of 15 live events published a town with no region or country. The region and
 * country are filled ONLY for a founding town the app knows is in California (FOUNDING_CITIES),
 * and the country only for a California region that a known town or the venue line itself stated;
 * an unknown place gets nothing invented. `region`/`country` are what the event or its line said.
 */
function regionAndCountry(
  locality: string | null,
  region: string | null,
  country: string | null,
  lineStatedRegion: boolean,
): { region: string | null; country: string | null } {
  const knownCaTown =
    !!locality && FOUNDING_CITIES.some((c) => c.toLowerCase() === locality.trim().toLowerCase())
  const r = region ?? (knownCaTown ? 'CA' : null)
  const isCa = !!r && ['ca', 'california'].includes(r.trim().toLowerCase())
  return { region: r, country: country ?? (isCa && (knownCaTown || lineStatedRegion) ? 'US' : null) }
}

/**
 * The host Person node (SCAN-1563), shared by organizer and performer. An event hosted by a person
 * alone emitted NO organizer (4 of 15 live events), and no event named a performer: this Person is
 * the organizer when neither a Circle nor a Space is named, and the performer whenever one is known.
 * The url is the organizer page only when the caller confirmed that page is listed; a name alone
 * otherwise.
 */
function hostPersonNode(host: { name: string; handle?: string | null } | null | undefined) {
  const name = clean(host?.name)
  const handle = clean(host?.handle)
  if (!name) return null
  return {
    '@type': 'Person',
    name,
    ...(handle ? { url: abs(`/discover/events/organizer/${encodeURIComponent(handle)}`) } : {}),
  }
}

export function eventSchema(event: PublicEvent & EventSchemaEnrichment) {
  const mode: 'in_person' | 'online' | 'hybrid' = event.attendance_mode ?? 'in_person'
  // Resolved ONCE and reused by startDate and endDate, so the two can never disagree about when
  // the event is. Offer.validFrom is deliberately NOT published: schema.org defines it as the
  // moment tickets go on sale, not the moment the event begins, and the sale-open instant lives on
  // the ticket tiers (lib/events/sales-window.ts), which this builder does not receive (SCAN-789).
  const startIso = eventIsoWithOffset(event.starts_at, event.time_zone)
  const endIso = eventIsoWithOffset(event.ends_at, event.time_zone)
  // Canonical public event URL is /events/<slug> (both the /events page's
  // alternates.canonical and the sitemap point there; /discover/events/<slug>
  // canonicalizes to it), so the schema url/image/offers all consolidate there.
  const url = abs(`/events/${event.slug}`)

  // City-level Place: addressLocality + optional city-level region/country, built from WHICHEVER
  // of the three exist (SCAN-790): Google treats location.address as required for a physical
  // Place, so an event with a region or country but no city still gets an address rather than
  // the bare placeholder. It never falls back to the free-text `location` line (SCAN-209), which is
  // whatever the host typed, EXCEPT when the host left the address visible (SCAN-867, below). An
  // event with no place at all is knowingly ineligible for the Event rich result; nothing is
  // invented for it.
  //
  // THE EXACT VENUE (ADR-1743, owner-ruled 2026-10-14): venue name, streetAddress, postalCode and a
  // GeoCoordinates point join the Place ONLY when the host left the address visible
  // (`hide_address === false`). A hidden-address event, or a caller that did not read the flag,
  // keeps exactly the city-level Place above (SCAN-209, ADR-825). See publishableVenue.
  const venue = publishableVenue(event.hide_address, event.venue)
  // SCAN-867: 147 public events carried their full address only in the free-text line, with the
  // address visible, and published a nameless Place. Under the same visible-only rule as the parts,
  // that line stands in for the street (and the name) when the parts are empty.
  const freeLine = event.hide_address === false ? clean(event.venue?.location) : null
  // SCAN-1563: that line used to go into streetAddress WHOLE, so a venue name ("Encinitas Viewpoint
  // Park") or a full "Venue, 123 Street, Town, CA 92000" line was published as a street. It is now
  // split (lib/events/venue-line.ts): no street number means a name and no street at all.
  const line = venue?.street ? null : parseVenueLine(freeLine)
  const street = venue?.street ?? line?.street ?? null
  const locality = event.city ?? line?.locality ?? null
  const { region, country } = regionAndCountry(locality, event.region ?? line?.region ?? null, event.country ?? line?.country ?? null, !!line?.region)
  const postal = venue?.postal ?? line?.postalCode ?? null
  const addr = {
    ...(street ? { streetAddress: street } : {}),
    ...(locality ? { addressLocality: locality } : {}),
    ...(region ? { addressRegion: region } : {}),
    ...(postal ? { postalCode: postal } : {}),
    ...(country ? { addressCountry: country } : {}),
  }
  const placeName =
    venue?.name ?? (venue?.street ? null : line?.name ?? line?.street) ?? locality ?? region ?? country ?? null
  const hasAddress = Object.keys(addr).length > 0
  const geo = venue?.geo
    ? { geo: { '@type': 'GeoCoordinates', latitude: venue.geo.lat, longitude: venue.geo.lng } }
    : {}
  const place = placeName
    ? {
        '@type': 'Place',
        name: placeName,
        ...(hasAddress ? { address: { '@type': 'PostalAddress', ...addr } } : {}),
        ...geo,
      }
    : { '@type': 'Place', name: 'Location shared with members' }

  // VirtualLocation for the online side. The URL is the public event page (where
  // a member signs in to get the real join link), never the members-only
  // online_url — that stays private.
  const virtual = { '@type': 'VirtualLocation', url }

  // Online → VirtualLocation; hybrid → both (schema.org allows an array);
  // in_person → the city-level Place.
  const location =
    mode === 'online' ? virtual : mode === 'hybrid' ? [place, virtual] : place

  // `undefined` = the caller supplied no tier data, so fall back to the event's own column.
  // An explicit `null` means "tiered and free" and must NOT fall through to price_cents.
  const priceCents =
    event.ticket_from_cents !== undefined ? event.ticket_from_cents : event.price_cents ?? null

  // An explicit `false` from a caller that CHECKED. `undefined` (the caller could not determine it)
  // leaves the Offer exactly as it was, so no existing caller changes behaviour by omission.
  const unsellable = event.payouts_ready === false

  const hostPerson = hostPersonNode(event.host_person)

  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: event.title,
    // The wall clock the host chose, carrying its zone's offset — see eventIsoWithOffset. Falls
    // back to the raw stored string only if the conversion cannot run at all, which for a
    // well-formed timestamp it always can; that branch exists so a malformed row degrades to the
    // old behaviour rather than dropping the field Google requires.
    startDate: startIso ?? event.starts_at,
    ...(endIso || event.ends_at ? { endDate: endIso ?? event.ends_at } : {}),
    eventStatus: event.is_cancelled
      ? 'https://schema.org/EventCancelled'
      : 'https://schema.org/EventScheduled',
    eventAttendanceMode: ATTENDANCE_MODE_URL[mode],
    // Google lists `image` as required for Event rich results, and this is the SITE card because
    // the per-event one cannot be named from here (LIVE-205).
    //
    // 🔴 THIS USED TO LEAD WITH abs(`/events/${event.slug}/opengraph-image`), AND THAT URL IS DEAD.
    // A metadata image route whose parent path contains a ROUTE GROUP gets a six-character hash
    // appended by Next (`getMetadataRouteSuffix`), and the per-event card sits under
    // app/(main)/, so it is served at `/events/<slug>/opengraph-image-lyffkg` and never at the
    // bare path — read straight out of .next/server on a real build, not inferred.
    //
    // ⚠️ AND "DEAD" DOES NOT MEAN 404, WHICH IS WHY IT SURVIVED. Measured on production
    // 2026-09-07, `/events/<slug>/opengraph-image` answers **200 with text/html** and
    // `x-matched-path: /` — the home page, served through the app's own catch-all. Structured
    // data was advertising an HTML document as an image. A 404 would at least have been visible
    // to a link checker; a 200 is invisible to everything except a content-type read, which is
    // exactly what the guard now does (LIVE-205, ADR-1220).
    //
    // The hash is a build detail nobody should hardcode: it is derived from the parent path and
    // would drift the moment a route group is added, renamed or removed. So the schema names the
    // ROOT card via SITE_OG_IMAGE, a static file (app/opengraph-image.jpg) at a path with no
    // route group in it and therefore no suffix — and WITH its extension, since the
    // extensionless form is the same 200-HTML trap. The SHARE card is unaffected and still
    // per-event: this page deliberately leaves openGraph.images unset so Next injects the
    // suffixed URL itself, which is the one mechanism that knows the hash.
    //
    // The event's OWN public cover leads when it has one (SCAN-660): it is the picture a rich
    // result or an answer engine should show for this event, and it is a plain public-bucket URL
    // with no suffix and no fuse. The site card stays as the second entry, so an event with no
    // cover still satisfies Google's "image is required" and nothing is invented.
    image: event.cover_url ? [event.cover_url, SITE_OG_IMAGE] : [SITE_OG_IMAGE],
    ...(event.description ? { description: event.description } : {}),
    location,
    url,
    // The hosting Circle, with the url the page itself links (the circle route is keyed by id, not
    // slug), so an answer engine can join the event to the host's indexed profile instead of a bare
    // name (SCAN-791).
    //
    // SCAN-1272: an event with no Circle but a networked hosting Space names that Space, with its
    // indexed profile as the url. The Circle still wins when both exist, because it is the group
    // that actually meets.
    //
    // SCAN-1563: else the host Person (hostPersonNode); that Person is always the performer.
    ...(event.circle_name
      ? {
          organizer: {
            '@type': 'Organization',
            name: event.circle_name,
            ...(event.circle_id ? { url: abs(`/discover/circles/${event.circle_id}`) } : {}),
          },
        }
      : event.host_space
        ? {
            organizer: {
              '@type': 'Organization',
              name: event.host_space.name,
              url: abs(`/spaces/${event.host_space.slug}`),
            },
          }
        : hostPerson
          ? { organizer: hostPerson }
          : event.organizer_name?.trim()
            ? { organizer: { '@type': 'Organization', name: event.organizer_name.trim() } }
            : {}),
    ...(hostPerson ? { performer: hostPerson } : {}),
    // Pricing. A TICKETED event carries its price on its active tiers, not on events.price_cents
    // (which stays null for them), so reading price_cents alone published "this event is free"
    // for every tier-priced event — wrong in the rich result, and a Google structured-data
    // mismatch against the page, which shows the real price. Prefer the tier authority whenever
    // the caller supplied it; see the three-state note on `ticket_from_cents` above.
    // The offer URL is the public event page — tickets are bought there after sign-in.
    //
    // 🔴 AND THE WHOLE BLOCK DROPS OUT when the caller says nobody can be paid: an Offer is an offer,
    // `isAccessibleForFree` is a claim about the same money, and both are false where there is no
    // way to pay. See the three-state note on `payouts_ready`. An `undefined` caller is unchanged.
    ...(unsellable
      ? {}
      : {
          isAccessibleForFree: !(priceCents && priceCents > 0),
          offers: {
            '@type': 'Offer',
            price: priceCents && priceCents > 0 ? (priceCents / 100).toFixed(2) : '0.00',
            // Upper-cased from the event's own column, mirroring productSchema below so the two Offer
            // builders in this file cannot denominate the same money two ways.
            priceCurrency: (event.currency ?? 'usd').toUpperCase(),
            // A page that says "full" while its structured data says InStock is a direct page-vs-schema
            // contradiction, and Google reads the mismatch as the page lying. `is_sold_out` is supplied
            // by whichever caller can see capacity; see the three-state note on the field.
            availability:
              event.is_cancelled || event.is_sold_out
                ? 'https://schema.org/SoldOut'
                : 'https://schema.org/InStock',
            url,
          },
        }),
  }
}

// ── ItemList (listings) ───────────────────────────────────────────────────────

export function circleListSchema(circles: PublicCircle[], listName: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: listName,
    numberOfItems: circles.length,
    itemListElement: circles.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: abs(`/discover/circles/${c.slug ?? c.id}`),
      name: c.name,
    })),
  }
}

// ── Circle (Organization) ─────────────────────────────────────────────────────
// A circle is a small standing LOCAL GROUP, so it maps to schema.org/Organization
// (the closest valid type — no "meetup group" exists). Only fields the public page
// already loads are emitted; the member count is NEVER fabricated, and the location
// stays CITY-LEVEL (addressLocality), same privacy contract as the rest of /discover.
// Mirrors the inline node the circle detail page used to carry, now a tested helper
// so it can't drift from the other entity schemas.
export function circleSchema(c: {
  id: string
  /** The canonical public key (LIVE-182). Optional so a caller holding only an id still builds a
   *  node rather than none, but every production caller passes it and the uuid is the fallback. */
  slug?: string | null
  name: string
  about?: string | null
  city?: string | null
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: c.name,
    url: abs(`/discover/circles/${c.slug ?? c.id}`),
    ...(c.about ? { description: c.about } : {}),
    ...(c.city
      ? {
          location: {
            '@type': 'Place',
            address: { '@type': 'PostalAddress', addressLocality: c.city },
          },
        }
      : {}),
  }
}

export function eventListSchema(events: PublicEvent[], listName: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: listName,
    numberOfItems: events.length,
    itemListElement: events.map((e, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      // The CANONICAL event page — /discover/events/<slug> canonicalizes there, and
      // structured data must reference the URL the page itself declares canonical, or
      // the ItemList leaks ranking signal onto the mirror.
      url: abs(`/events/${e.slug}`),
      name: e.title,
    })),
  }
}

// ── City event list WITH Event nodes (LIVE-807, ADR-1720 workstream 9) ─────────
// A city page (or a city × practice page) is the one place a search engine should learn what is
// on, where, and when, so its list carries a full schema.org Event per item instead of bare URLs.
// Each node is eventSchema's own output (city-level Place, image, offers, the zone-correct
// startDate), so it is valid on its own: the SCAN-664 failure was items missing location and
// image, which this cannot produce. Only events WITH a city are listed, because a city-less node
// would carry the members-only placeholder Place Google flags. Privacy is eventSchema's: city
// level only, never a venue or coordinates (ADR-186).
export function cityEventListSchema(events: (PublicEvent & EventSchemaEnrichment)[], listName: string) {
  const located = events.filter((e) => e.city)
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: listName,
    numberOfItems: located.length,
    itemListElement: located.map((e, i) => {
      const { '@context': _context, ...node } = eventSchema(e)
      return { '@type': 'ListItem', position: i + 1, item: { ...node, '@type': 'Event' } }
    }),
  }
}

// ── ItemList of upcoming events (the /events listing) ───────────────────────────
// The AEO signal for the member's own events home + the marketplace Events tab's
// canonical target (/events). Bare ListItems pointing at the CANONICAL public event page
// /events/<slug>, so the listing consolidates ranking there (the function explains why they
// are no longer nested Event nodes, SCAN-664).
//
// PRIVACY (ADR-186): this listing is built from the free-text venue `location` on the
// browse row, which is NOT a city-redacted field, so we deliberately emit NO location
// at all, only url + name. The precise, privacy-safe Place lives on the per-event
// canonical page (eventSchema), which reads the redacted city.
// Structurally typed (a subset of EventRow) so lib/jsonld stays dependency-light.
type EventListingInput = {
  slug: string
  title: string
  starts_at: string
  /** Same requirement, same reason as `EventSchemaEnrichment.time_zone`: `starts_at` is a wall
   *  clock kept as UTC parts, so a listing that publishes it raw is as wrong as the detail page
   *  was (SCAN-207). Absent falls back to the community zone. */
  time_zone?: string | null
  is_cancelled?: boolean | null
}

export function eventsListingSchema(events: readonly EventListingInput[], listName: string) {
  // SUMMARY form (SCAN-664): a ListItem with `url` and `name`, the shape Google documents for a
  // listing whose items each have their own page, and the shape eventListSchema and topicListSchema
  // already use. This used to nest a full Event node per item, and an Event with no `location` and
  // no `image` is an INVALID Event item in Search Console, one per listed event; the listing cannot
  // carry a location (ADR-186) and the detail page already carries the whole node. The canonical
  // /events/<slug> url is what consolidates the ranking, and it is still here.
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: listName,
    numberOfItems: events.length,
    itemListElement: events.map((e, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: abs(`/events/${e.slug}`),
      name: e.title,
    })),
  }
}

export function topicListSchema(channels: TopicalChannel[], listName: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: listName,
    numberOfItems: channels.length,
    itemListElement: channels.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: abs(`/discover/topics/${c.slug}`),
      name: c.name,
    })),
  }
}

// ── Journey (HowTo) ───────────────────────────────────────────────────────────
// A published library Journey maps cleanly onto schema.org/HowTo: an ordered set
// of repeatable steps (Practices) that build toward an outcome. HowTo is the
// answer-engine lever for guides (CONTENT-VOICE §8b) — one of the few types AI
// Overviews lift step-by-step. Each step deep-links back to the public Journey
// page; no member data is exposed (steps are the author's public Practice list).

export function journeySchema(plan: JourneyPlan, items: JourneyPlanItem[]) {
  const url = abs(`/discover/journeys/${plan.slug}`)
  // Only LEAF blocks are steps. Phases and modules are containers (isContainer in
  // lib/journeys/block-order.ts, restated here because this module is loaded standalone by the SEO
  // probes), and listing them as "Step N" told answer engines a 12-phase Journey had 24 steps.
  const isContainerBlock = (t: string | null | undefined) => t === 'phase' || t === 'module'
  const steps = items.filter((it) => !isContainerBlock(it.block_type))
  // Estimated total time from each step's own est_minutes, when known (lives on the item, not the
  // embedded practice — see ITEM_COLS in lib/journey-plans.ts).
  const totalMinutes = steps.reduce((sum, it) => {
    return sum + (it.est_minutes ?? 0)
  }, 0)
  // The Journey's OWN public cover leads when it has one, the way an Event's does (SCAN-660). A
  // storage path or anything that is not an absolute https url is skipped, never invented.
  const cover = plan.cover_image && /^https:\/\//.test(plan.cover_image) ? plan.cover_image : null

  return {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: plan.title,
    ...(plan.summary ? { description: plan.summary } : {}),
    image: cover ? [cover, SITE_OG_IMAGE] : [SITE_OG_IMAGE],
    url,
    ...(totalMinutes > 0 ? { totalTime: `PT${totalMinutes}M` } : {}),
    step: steps.map((it, i) => {
      const isPractice = (it.block_type ?? 'practice') === 'practice'
      const name = (isPractice ? it.practice?.title : it.title) ?? it.title ?? `Step ${i + 1}`
      return {
        '@type': 'HowToStep',
        position: i + 1,
        name,
        text: it.note ?? (isPractice ? it.practice?.description : null) ?? name,
        url: `${url}#step-${i + 1}`,
      }
    }),
  }
}

/**
 * The Offer on a PRICED Journey, as a Product node beside the HowTo (ADR-1400).
 *
 * 🔴 A SEPARATE NODE, not a field on `journeySchema`. That builder emits `HowTo`, which carries no
 * `offers` in schema.org, and switching its @type to Product to make room would throw away the
 * step-by-step result a free Journey already earns. A paid Journey is both things: a method AND
 * something for sale. Emitting two nodes says exactly that, and a free Journey emits only the first.
 *
 * `url` is the CANONICAL page, never `/market/<uuid>`: a re-price archives the product row and
 * writes a new one (ADR-1397), so the product URL is not stable across a price change while the
 * Journey slug is.
 *
 * Ratings resolve through the Journey plan (LIVE-392), so a re-price does not drop the
 * AggregateRating node that search already indexed against this slug.
 */
export function journeyOfferSchema(
  plan: JourneyPlan,
  offer: { priceCents: number; currency: string },
  soldOut: boolean,
  aggregateRating?: { ratingValue: number; reviewCount: number } | null,
) {
  const url = abs(`/discover/journeys/${plan.slug}`)
  const rating = aggregateRatingNode(aggregateRating)
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: plan.title,
    ...(plan.summary ? { description: plan.summary } : {}),
    image: [SITE_OG_IMAGE],
    url,
    offers: {
      '@type': 'Offer',
      url,
      price: (offer.priceCents / 100).toFixed(2),
      priceCurrency: (offer.currency || 'usd').toUpperCase(),
      availability: soldOut
        ? 'https://schema.org/SoldOut'
        : 'https://schema.org/InStock',
    },
    ...(rating ? { aggregateRating: rating } : {}),
  }
}

// ── ItemList (Journey listing) ────────────────────────────────────────────────

export function journeyListSchema(plans: Pick<JourneyPlan, 'slug' | 'title'>[], listName: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: listName,
    numberOfItems: plans.length,
    itemListElement: plans.map((p, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: abs(`/discover/journeys/${p.slug}`),
      name: p.title,
    })),
  }
}

/** A course library's ItemList for the Course host carousel: each entry is the course's ONE canonical
 *  page (a /courses/<slug> page for Frequency's own courses), which carries its own Course node. Google
 *  reads a summary page like this as a carousel only with at least three courses marked up. */
export function courseListSchema(courses: { path: string; name: string }[], listName: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: listName,
    numberOfItems: courses.length,
    itemListElement: courses.map((c, i) => ({ '@type': 'ListItem', position: i + 1, url: abs(c.path), name: c.name })),
  }
}

// ── Journey as a Course ───────────────────────────────────────────────────────
// Every public Journey is a training module (owner 2026-11-18: "These journeys will be Training modules
// within Frequency"), so its public page states it as a schema.org/Course: the type Google's Course list
// and Course info results read. HowTo no longer earns a result of its own.
//
// What a Course info result needs, and where it comes from here:
//   provider            the hosting Space (or Frequency itself for a house course)
//   offers              free: price 0 in the Free category; priced: the Journey's live price
//   hasCourseInstance   courseMode plus courseWorkload (the lessons' own est_minutes) or courseSchedule
//                       (a live Run), with the start and end dates when the Run has sessions on the calendar
//   syllabusSections    the Journey's top-level phases, so an answer engine sees the shape of the course
// Nothing is invented: a field this file cannot read from the plan is left out.

export interface CourseRun {
  /** ISO dates of the first and last session. */
  startDate: string
  endDate?: string
  /** Live sessions in the Run, and how long each one is. */
  sessions: number
  sessionMinutes: number
  repeatFrequency?: 'Daily' | 'Weekly' | 'Monthly'
}

export function journeyCourseSchema(
  plan: JourneyPlan,
  items: JourneyPlanItem[],
  opts: {
    /** The course's canonical page. */
    path: string
    provider?: { name: string; url: string } | null
    offer?: { priceCents: number; currency: string } | null
    aggregateRating?: { ratingValue: number; reviewCount: number } | null
    outcomes?: string[]
    instructors?: { name: string; path?: string }[]
    run?: CourseRun | null
  },
) {
  const url = abs(opts.path)
  const isContainerBlock = (t: string | null | undefined) => t === 'phase' || t === 'module'
  const leaves = items.filter((it) => !isContainerBlock(it.block_type))
  const minutes = leaves.reduce((sum, it) => sum + (it.est_minutes ?? 0), 0)
  const phases = items.filter((it) => (it.block_type as string | null | undefined) === 'phase' && !it.parent_id)
  const cover = plan.cover_image
    ? /^https:\/\//.test(plan.cover_image)
      ? plan.cover_image
      : plan.cover_image.startsWith('/')
        ? abs(plan.cover_image)
        : null
    : null
  const provider = opts.provider
    ? { '@type': 'Organization', name: opts.provider.name, url: opts.provider.url }
    : { '@type': 'Organization', '@id': ORG_ID, name: SITE_NAME, url: SITE_URL }
  const offers = opts.offer
    ? {
        '@type': 'Offer',
        category: 'Paid',
        price: (opts.offer.priceCents / 100).toFixed(2),
        priceCurrency: (opts.offer.currency || 'usd').toUpperCase(),
        url,
      }
    : { '@type': 'Offer', category: 'Free', price: '0', priceCurrency: 'USD', url }
  const live = opts.run && opts.run.sessions > 0
  const mode = plan.meeting?.format === 'in_person' ? 'Onsite' : 'Online'
  const instance = {
    '@type': 'CourseInstance',
    courseMode: mode,
    ...(live
      ? {
          courseSchedule: {
            '@type': 'Schedule',
            duration: `PT${opts.run!.sessionMinutes}M`,
            repeatFrequency: opts.run!.repeatFrequency ?? 'Weekly',
            repeatCount: opts.run!.sessions,
            startDate: opts.run!.startDate,
            ...(opts.run!.endDate ? { endDate: opts.run!.endDate } : {}),
          },
        }
      : minutes > 0
        ? { courseWorkload: `PT${minutes}M` }
        : {}),
    ...(opts.instructors?.length
      ? { instructor: opts.instructors.map((p) => ({ '@type': 'Person', name: p.name, ...(p.path ? { url: abs(p.path) } : {}) })) }
      : {}),
  }
  const rating = aggregateRatingNode(opts.aggregateRating)
  return {
    '@context': 'https://schema.org',
    '@type': 'Course',
    name: plan.title,
    description: plan.summary ?? plan.title,
    url,
    image: cover ? [cover, SITE_OG_IMAGE] : [SITE_OG_IMAGE],
    inLanguage: 'en',
    isAccessibleForFree: !opts.offer,
    provider,
    offers,
    // `difficulty` is selected (PLAN_COLS) but not on the JourneyPlan type.
    ...((plan as { difficulty?: string | null }).difficulty
      ? { educationalLevel: (plan as { difficulty?: string | null }).difficulty === 'gentle' ? 'Beginner' : 'Intermediate' }
      : {}),
    // A live Run takes its sessions' time, not the lessons' reading estimates: four 90-minute meetings
    // are six hours, and saying "107 minutes" beside a schedule of four 90-minute meetings contradicted
    // the schedule in the same node (SCAN-1636).
    ...(live
      ? { timeRequired: `PT${opts.run!.sessions * opts.run!.sessionMinutes}M` }
      : minutes > 0
        ? { timeRequired: `PT${minutes}M` }
        : {}),
    ...(opts.outcomes?.length ? { teaches: opts.outcomes } : {}),
    ...(phases.length
      ? {
          syllabusSections: phases.map((p) => ({
            '@type': 'Syllabus',
            name: p.title ?? '',
            ...(p.body ? { description: p.body.split('\n')[0] } : {}),
          })),
        }
      : {}),
    hasCourseInstance: instance,
    ...(rating ? { aggregateRating: rating } : {}),
  }
}

// ── Person ────────────────────────────────────────────────────────────────────
// A public profile of a real person (an event organizer/host, a practitioner). schema.org/Person
// gives an answer engine an identity node for "who hosts X" / "who runs Y". Name + canonical url +
// optional avatar image only, no email, no member data.

export function personSchema(p: { name: string; path: string; image?: string | null }) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: p.name,
    url: abs(p.path),
    ...(p.image ? { image: absUrl(p.image) } : {}),
  }
}

// ── Space (entity profile) ──────────────────────────────────────────────────────
// A networked entity Space (/spaces/<slug>) is a PUBLIC profile by design (visibility = 'network'),
// so it is a real schema.org node, not a city-redacted one. After the ADR-552 type collapse there are
// two public types: a `business` (whatever its free Focus, place-based or not) maps to LocalBusiness,
// and a `nonprofit` maps to a plain Organization. The @type maps off the Space's type so an answer
// engine knows what kind of thing it is. NETWORK spaces only: a Private space never reaches this
// builder (the page emits noindex and omits the schema). Brand name + tagline only; no member data.

/** The @type a Space's type maps to: `business` is a place-based LocalBusiness; `nonprofit` (and any
 *  unknown/internal host like `root`) is a plain Organization, so the node is never blank. */
function spaceSchemaType(type: string): 'LocalBusiness' | 'Organization' {
  if (type === 'business') return 'LocalBusiness'
  return 'Organization'
}

/** The entity node a published Space WEBSITE carries on its own origin (danieltyack.com), so the site
 *  describes the Space and not only Frequency, whose Organization node every page inherits from the
 *  root layout. Its @id is the site origin, the one URL the profile's canonical and sitemap also name. */
export function siteEntitySchema(site: {
  type: string
  name: string
  url: string
  description?: string | null
  images?: readonly (string | null | undefined)[]
  sameAs?: readonly (string | null | undefined)[]
}) {
  const url = site.url.replace(/\/$/, '')
  const image = cleanStrings(site.images).map((src) => absUrl(src, url))
  const sameAs = cleanStrings(site.sameAs)
  return {
    '@context': 'https://schema.org',
    '@type': spaceSchemaType(site.type),
    '@id': `${url}/#business`,
    name: site.name,
    url: `${url}/`,
    ...(site.description ? { description: site.description } : {}),
    ...(image.length ? { image } : {}),
    ...(sameAs.length ? { sameAs } : {}),
  }
}

/** The optional, backward-compatible superset input for spaceSchema. Every field beyond the base
 *  four is OPTIONAL and emitted only when present, so existing callers are unchanged. This is the
 *  single place the LocalBusiness/Organization node is shaped; callers PASS values (reviews ->
 *  aggregateRating, socials -> sameAs, etc.) as sources land, never re-declare the signature. */
interface SpaceSchemaInput {
  slug: string
  type: string
  name: string
  tagline?: string | null
  logoUrl?: string | null
  /** Social / profile URLs that identify this same entity (entity resolution + AIO citation). */
  sameAs?: readonly (string | null | undefined)[] | null
  telephone?: string | null
  /** A relative price indicator, e.g. '$' or '$$'. */
  priceRange?: string | null
  address?: {
    streetAddress?: string | null
    addressLocality?: string | null
    addressRegion?: string | null
    postalCode?: string | null
    addressCountry?: string | null
  } | null
  geo?: { latitude: number; longitude: number } | null
  /** schema.org openingHours strings, e.g. 'Mo-Fr 09:00-17:00'. */
  openingHours?: readonly (string | null | undefined)[] | null
  /** A place or region served (for services without a storefront). */
  areaServed?: string | null
  /** Emitted ONLY when reviewCount > 0. Never emit a null/zero rating: answer engines silently drop
   *  malformed schema, which would negate the SEO investment. */
  aggregateRating?: { ratingValue: number; reviewCount: number } | null
}

/** Drop null/empty/whitespace entries from an optional string list. */
function cleanStrings(list: readonly (string | null | undefined)[] | null | undefined): string[] {
  return (list ?? []).filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
}

/** A schema.org PostalAddress from the present sub-fields, or null when none are set. */
function postalAddress(a: SpaceSchemaInput['address']) {
  if (!a) return null
  const entries = Object.entries({
    streetAddress: a.streetAddress,
    addressLocality: a.addressLocality,
    addressRegion: a.addressRegion,
    postalCode: a.postalCode,
    addressCountry: a.addressCountry,
  }).filter(([, v]) => typeof v === 'string' && v.trim().length > 0)
  if (entries.length === 0) return null
  return { '@type': 'PostalAddress', ...Object.fromEntries(entries) }
}

export function spaceSchema(space: SpaceSchemaInput) {
  const url = abs(`/spaces/${space.slug}`)
  // The operator's own logo (an arbitrary URL) is the primary image when set, then the site card,
  // so the node always has an image (rich-result bar).
  //
  // 🔴 THE PER-SPACE OG CARD USED TO SIT BETWEEN THEM, and that URL 404s for the same reason the
  // event one did (LIVE-205): app/(public)/spaces/[slug]/opengraph-image.tsx is under a route group,
  // so Next serves it at `/spaces/<slug>/opengraph-image-tt3pwa`. Removed rather than hardcoded —
  // the suffix is Next's to derive. The share card is unaffected and still per-Space.
  const image = [...(space.logoUrl ? [absUrl(space.logoUrl)] : []), SITE_OG_IMAGE]

  const sameAs = cleanStrings(space.sameAs)
  const openingHours = cleanStrings(space.openingHours)
  const address = postalAddress(space.address)
  const geo =
    space.geo && Number.isFinite(space.geo.latitude) && Number.isFinite(space.geo.longitude)
      ? { '@type': 'GeoCoordinates', latitude: space.geo.latitude, longitude: space.geo.longitude }
      : null
  const rating =
    space.aggregateRating && space.aggregateRating.reviewCount > 0
      ? {
          '@type': 'AggregateRating',
          ratingValue: space.aggregateRating.ratingValue,
          reviewCount: space.aggregateRating.reviewCount,
        }
      : null

  return {
    '@context': 'https://schema.org',
    '@type': spaceSchemaType(space.type),
    // A stable entity URI so search + answer engines resolve the Space as one entity across the
    // network profile and any future custom domain (AIO).
    '@id': url,
    name: space.name,
    url,
    image,
    ...(space.tagline ? { description: space.tagline } : {}),
    ...(sameAs.length ? { sameAs } : {}),
    ...(space.telephone ? { telephone: space.telephone } : {}),
    ...(space.priceRange ? { priceRange: space.priceRange } : {}),
    ...(address ? { address } : {}),
    ...(geo ? { geo } : {}),
    ...(openingHours.length ? { openingHours } : {}),
    ...(space.areaServed ? { areaServed: space.areaServed } : {}),
    ...(rating ? { aggregateRating: rating } : {}),
  }
}

// ── Opening hours (free text → schema.org openingHours) ─────────────────────────
// A Space stores hours as free text (one line per day, e.g. "Mon-Fri 9-5"). schema.org wants a strict
// `openingHours` string ("Mo-Fr 09:00-17:00"). This is a BEST-EFFORT parser: it converts the common
// formats operators actually type and DROPS any line it can't confidently parse (never emit invalid
// schema — answer engines silently discard a malformed node, which would negate the whole SEO node).
// The free-text field stays the source for display; this only feeds the structured data. PURE + total.

const DAY_CODE: Record<string, string> = {
  mon: 'Mo', monday: 'Mo',
  tue: 'Tu', tues: 'Tu', tuesday: 'Tu',
  wed: 'We', weds: 'We', wednesday: 'We',
  thu: 'Th', thur: 'Th', thurs: 'Th', thursday: 'Th',
  fri: 'Fr', friday: 'Fr',
  sat: 'Sa', saturday: 'Sa',
  sun: 'Su', sunday: 'Su',
}
// Whole-week shorthands operators type ("Weekdays 9-5", "Daily 8-8").
const DAY_GROUP: Record<string, string> = {
  weekday: 'Mo-Fr', weekdays: 'Mo-Fr',
  weekend: 'Sa-Su', weekends: 'Sa-Su',
  daily: 'Mo-Su', everyday: 'Mo-Su',
}

/** Parse one clock token ("9", "9:30", "9am", "5:00 PM") to minutes-since-midnight, or null. PURE. */
function parseClock(raw: string): { minutes: number; hadMeridiem: boolean } | null {
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(raw.trim())
  if (!m) return null
  let hour = Number(m[1])
  const min = m[2] ? Number(m[2]) : 0
  const mer = m[3]?.toLowerCase()
  if (hour > 23 || min > 59) return null
  if (mer === 'pm' && hour < 12) hour += 12
  else if (mer === 'am' && hour === 12) hour = 0
  return { minutes: hour * 60 + min, hadMeridiem: !!mer }
}

const pad2 = (n: number) => String(n).padStart(2, '0')
const fmtClock = (minutes: number) => `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`

/** Resolve the day part of a line ("Mon", "Mon-Fri", "Mon to Fri", "Weekdays") to a schema.org day
 *  token, or null when it isn't a recognizable day/range. PURE. */
function parseDays(raw: string): string | null {
  const t = raw.trim().toLowerCase().replace(/\.+$/, '')
  const group = DAY_GROUP[t.replace(/\s+/g, '')]
  if (group) return group
  // A range: "mon-fri", "mon to fri", "monday through friday".
  const range = /^([a-z]+)\s*(?:-|–|to|through|thru)\s*([a-z]+)$/i.exec(t)
  if (range) {
    const from = DAY_CODE[range[1]]
    const to = DAY_CODE[range[2]]
    return from && to ? `${from}-${to}` : null
  }
  const single = DAY_CODE[t]
  return single ?? null
}

/** Convert free-text hours (one entry per line) into schema.org `openingHours` strings, dropping any
 *  line that can't be parsed. Returns [] when nothing parses. PURE + total. */
export function parseOpeningHours(hours: string | null | undefined): string[] {
  if (!hours) return []
  const out: string[] = []
  for (const line of hours.split(/[\n;]+/)) {
    const trimmed = line.trim()
    if (!trimmed) continue
    // A day part, then a time RANGE. Split on the FIRST comma-or-space gap between the two, tolerating
    // "Mon-Fri: 9-5" / "Mon-Fri, 9 to 5" / "Monday 9:00 AM - 5:00 PM".
    const m = /^(.+?)[,:\s]+(\d.*)$/.exec(trimmed)
    if (!m) continue
    const days = parseDays(m[1])
    if (!days) continue
    // The time range: two clocks split by "-", "–", "to", or "till".
    const times = /^(.+?)\s*(?:-|–|to|till|until|thru)\s*(.+)$/i.exec(m[2].trim())
    if (!times) continue
    const start = parseClock(times[1])
    const end = parseClock(times[2])
    if (!start || !end) continue
    let endMinutes = end.minutes
    // "9-5" with no am/pm reads as 9:00-17:00: if the end lands at or before the start and neither side
    // named a meridiem, treat the end as PM (best-effort for the common bare-number range).
    if (endMinutes <= start.minutes && !start.hadMeridiem && !end.hadMeridiem && endMinutes + 720 <= 1440) {
      endMinutes += 720
    }
    if (endMinutes <= start.minutes) continue
    out.push(`${days} ${fmtClock(start.minutes)}-${fmtClock(endMinutes)}`)
  }
  return out
}

/** An ItemList of Space profiles, for a directory / programmatic hub page (SEO). Each item points at
 *  the Space's public profile so an answer engine can walk the list to the entity nodes. */
export function spaceListSchema(spaces: { slug: string; name: string }[], listName: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: listName,
    numberOfItems: spaces.length,
    itemListElement: spaces.map((s, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: abs(`/spaces/${s.slug}`),
      name: s.name,
    })),
  }
}

// ── Practice (HowTo) ────────────────────────────────────────────────────────────
// A Practice is "one core real-world act" — a how-to. HowTo is the answer-engine lever for
// guides (CONTENT-VOICE §8b), so each public practice page is a crawlable "how to do X".

export function practiceSchema(p: {
  id: string
  slug?: string | null
  title: string
  summary?: string | null
  description?: string | null
  body?: string | null
}) {
  const url = abs(`/discover/practices/${p.slug ?? p.id}`)
  const desc = p.summary ?? p.description ?? undefined
  return {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: p.title,
    ...(desc ? { description: desc } : {}),
    image: [SITE_OG_IMAGE],
    url,
    step: [
      {
        '@type': 'HowToStep',
        position: 1,
        name: p.title,
        text: p.body ?? desc ?? p.title,
        url,
      },
    ],
  }
}

export function practiceListSchema(
  practices: { id: string; slug?: string | null; title: string }[],
  listName: string,
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: listName,
    numberOfItems: practices.length,
    itemListElement: practices.map((p, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: abs(`/discover/practices/${p.slug ?? p.id}`),
      name: p.title,
    })),
  }
}

// ── FAQ ───────────────────────────────────────────────────────────────────────

export function faqSchema(qas: { q: string; a: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: qas.map(({ q, a }) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: { '@type': 'Answer', text: a },
    })),
  }
}

// ── Course ────────────────────────────────────────────────────────────────────
// A course Frequency itself teaches (schema.org/Course), for a course sales page. The provider is the
// ONE Frequency Organization node (shared @id). `free` emits a zero-price Offer in the Free category,
// which is how Course rich results read a free course; a priced course passes no `free` and gets no
// Offer here (a priced Journey's Offer already ships as journeyOfferSchema on its Journey page).
// `workload`, `schedule` and `inLanguage` are optional, emitted only when given: a page states the rhythm
// it actually promises rather than a total this file works out.

export function courseSchema(course: {
  name: string
  description: string
  path: string
  image?: string | null
  free?: boolean
  /** ISO 8601 duration of the whole course, e.g. `PT4H`. */
  workload?: string
  /** The rhythm, when the course states one (e.g. about an hour, weekly, four times). */
  schedule?: { duration: string; repeatFrequency: 'Daily' | 'Weekly' | 'Monthly'; repeatCount: number }
  /** A course with a public Journey page names it, so the two nodes resolve as one course. */
  sameAs?: string
  inLanguage?: string
}) {
  const url = abs(course.path)
  return {
    '@context': 'https://schema.org',
    '@type': 'Course',
    name: course.name,
    description: course.description,
    url,
    ...(course.image ? { image: [course.image.startsWith('http') ? course.image : abs(course.image)] } : {}),
    ...(course.sameAs ? { sameAs: abs(course.sameAs) } : {}),
    inLanguage: course.inLanguage ?? 'en',
    isAccessibleForFree: Boolean(course.free),
    provider: { '@type': 'Organization', '@id': ORG_ID, name: SITE_NAME, url: SITE_URL },
    ...(course.free
      ? { offers: { '@type': 'Offer', category: 'Free', price: '0', priceCurrency: 'USD', url } }
      : {}),
    hasCourseInstance: {
      '@type': 'CourseInstance',
      courseMode: 'Online',
      ...(course.workload ? { courseWorkload: course.workload } : {}),
      ...(course.schedule ? { courseSchedule: { '@type': 'Schedule', ...course.schedule } } : {}),
    },
  }
}

// ── Help article ──────────────────────────────────────────────────────────────
// Help-center articles are answer-engine targets for "how do I…" questions.
// Article schema signals an authoritative, dated source so engines (and Google's
// rich results) can cite them. Publisher is the Organization; we keep it lean.

export function articleSchema(article: {
  title: string
  description: string
  path: string
  /** When the article was first published (ISO). Emits datePublished. */
  published?: string | null
  /** When the article was last updated (ISO). Emits dateModified. */
  updated?: string | null
  /** One or more image URLs (absolute, or root-relative — normalized via abs). */
  image?: string | string[] | null
  /** The node type. Article (default) is right for an editorial document; a block document that IS
   *  the page (the home page, /about) is a WebPage or AboutPage, which carries the same headline,
   *  dates, author and publisher but is not an Article headlined by its hero line (SCAN-802). */
  type?: 'Article' | 'WebPage' | 'AboutPage'
}) {
  const type = article.type ?? 'Article'
  const images = article.image
    ? (Array.isArray(article.image) ? article.image : [article.image]).map((src) =>
        src.startsWith('http') ? src : abs(src),
      )
    : undefined
  return {
    '@context': 'https://schema.org',
    '@type': type,
    headline: article.title,
    description: article.description,
    url: abs(article.path),
    // An Article points at the WebPage it is the main entity of; a WebPage node IS that page, so it
    // carries the @id itself rather than pointing at a second copy of itself.
    ...(type === 'Article'
      ? { mainEntityOfPage: { '@type': 'WebPage', '@id': abs(article.path) } }
      : { '@id': abs(article.path) }),
    ...(article.published ? { datePublished: article.published } : {}),
    ...(article.updated ? { dateModified: article.updated } : {}),
    ...(images ? { image: images } : {}),
    // Author + publisher both resolve to the ONE Frequency Organization node (shared @id), so an answer
    // engine attributes every help article to the same entity it resolved site-wide (E-E-A-T, AIO).
    author: { '@type': 'Organization', '@id': ORG_ID, name: SITE_NAME, url: SITE_URL },
    publisher: {
      '@type': 'Organization',
      '@id': ORG_ID,
      name: SITE_NAME,
      url: SITE_URL,
      logo: { '@type': 'ImageObject', url: abs('/icons/icon-512.png') },
    },
  }
}

// ── HowTo (generic guide) ───────────────────────────────────────────────────────
// The general-purpose schema.org/HowTo builder for any step-by-step guide (a
// "how to do X" article or pillar page). HowTo is the answer-engine lever AI
// Overviews lift step by step (CONTENT-VOICE §8b). journeySchema and
// practiceSchema build HowTos from specific game objects; this one takes a plain
// name + description + ordered steps for editorial guides. Each step is a
// HowToStep with a name and text; an optional per-step url deep-links it.

export function howToSchema(howTo: {
  name: string
  description?: string | null
  /** One or more image URLs (absolute, or root-relative — normalized via abs). */
  image?: string | string[] | null
  /** ISO 8601 duration for the whole guide, e.g. "PT15M". */
  totalTime?: string | null
  steps: { name: string; text: string; url?: string | null }[]
}) {
  const images = howTo.image
    ? (Array.isArray(howTo.image) ? howTo.image : [howTo.image]).map((src) =>
        src.startsWith('http') ? src : abs(src),
      )
    : [SITE_OG_IMAGE]
  return {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: howTo.name,
    ...(howTo.description ? { description: howTo.description } : {}),
    image: images,
    ...(howTo.totalTime ? { totalTime: howTo.totalTime } : {}),
    step: howTo.steps.map((s, i) => ({
      '@type': 'HowToStep',
      position: i + 1,
      name: s.name,
      text: s.text,
      ...(s.url ? { url: s.url } : {}),
    })),
  }
}

// ── Product reviews + rating (commerce AIO) ─────────────────────────────────────
// The two nodes that make a Product star-rich-result eligible AND give answer engines
// quotable member sentiment: an AggregateRating (average + count) and a handful of
// individual schema.org Review nodes. Both are the SINGLE source both commerce surfaces
// (Market /market/[id] and the Frequency Store /store/[id]) build from, so their rating
// schema can never drift. Every node is gated on REAL data — a null/zero rating or an
// empty author/body is dropped, never faked, because answer engines silently discard a
// malformed node, which would negate the whole SEO investment.

/** The 1-5 star scale every rating node advertises (bestRating/worstRating), so an engine reads a
 *  4.8 correctly rather than assuming a 1-100 or 1-10 scale. */
const RATING_BEST = 5
const RATING_WORST = 1
/** How many individual Review nodes ride a Product node. Enough to be quotable, capped so the JSON-LD
 *  stays lean (Google reads the aggregate for stars; the individual nodes are for AIO citation). */
const REVIEW_NODES_CAP = 8

/** One member review, mapped onto a schema.org Review node. `author` is the reviewer's display name;
 *  `body` is the quotable text; `datePublished` is the ISO date. Any entry missing a real author name
 *  or a non-empty body is dropped (never a placeholder). */
export interface ProductReviewInput {
  author: string | null | undefined
  rating: number | null | undefined
  body: string | null | undefined
  datePublished: string | null | undefined
}

/** A schema.org AggregateRating (average + count) on the 1-5 scale, or null when there are no visible
 *  reviews. Never emits a fake 0 — answer engines drop a malformed node. Shared by productSchema and
 *  the shared listing JSON-LD so both commerce surfaces carry an identical rating shape. */
export function aggregateRatingNode(
  rating: { ratingValue: number; reviewCount: number } | null | undefined,
): object | null {
  if (!rating || !(rating.reviewCount > 0) || !Number.isFinite(rating.ratingValue)) return null
  return {
    '@type': 'AggregateRating',
    ratingValue: rating.ratingValue,
    reviewCount: rating.reviewCount,
    bestRating: RATING_BEST,
    worstRating: RATING_WORST,
  }
}

/** schema.org Review nodes for a product's individual reviews, to nest under a Product's `review`
 *  property (no @context — the parent Product carries it). AIO lever: quotable review text + star
 *  rich-result eligibility. Emits ONLY reviews with a real author name AND a non-empty body (never a
 *  placeholder), the rating clamped to the 1-5 scale, capped so the node stays lean. Returns [] when
 *  nothing qualifies, so the caller drops the `review` property entirely rather than emit an empty one. */
export function productReviewNodes(
  reviews: readonly ProductReviewInput[] | null | undefined,
  cap = REVIEW_NODES_CAP,
): object[] {
  const out: object[] = []
  for (const r of reviews ?? []) {
    if (out.length >= cap) break
    const name = r.author?.trim()
    const body = r.body?.trim()
    const rating = Number(r.rating)
    if (!name || !body || !Number.isFinite(rating) || rating < RATING_WORST) continue
    const ratingValue = Math.min(RATING_BEST, Math.max(RATING_WORST, rating))
    out.push({
      '@type': 'Review',
      author: { '@type': 'Person', name },
      reviewRating: { '@type': 'Rating', ratingValue, bestRating: RATING_BEST, worstRating: RATING_WORST },
      reviewBody: body,
      ...(r.datePublished ? { datePublished: r.datePublished } : {}),
    })
  }
  return out
}

// ── Product / Offer (maker, shop, Space storefront, the /pricing plans) ─────────
// One crawlable Product per sellable item — the AEO node an answer engine cites for
// "where can I buy X". Price in major units, 2dp, currency upper-cased (mirrors Event).
// /pricing emits one per paid offering on the five-tier ladder (ADR-1709): Crew, Business,
// Collective and Non Profit, each a monthly subscription read off the catalog.

export function productSchema(p: {
  title: string
  description?: string | null
  image?: string | null
  /** Price in MINOR units (cents). Omit / null for an item with no set price (e.g. "contact for pricing"):
   *  the Product node is still emitted, just without an Offer, so answer engines never see a bogus $0. */
  priceCents?: number | null
  currency?: string | null
  inStock?: boolean
  /**
   * The billing period for a RECURRING price, e.g. 'MON' for a monthly subscription (UN/CEFACT code).
   *
   * 🔴 Omitting this on a subscription publishes a lie. A bare `price: "19.00"` on an Offer means a
   * one-off nineteen dollars, so a $19/**mo** plan reads to an answer engine as a flat $19 purchase —
   * and price is exactly the field those engines quote back verbatim. Pass 'MON' for a monthly plan.
   * The sibling housing helper in this file already does this correctly with a UnitPriceSpecification;
   * the plan tiers simply never did.
   */
  billingPeriodCode?: 'MON' | 'ANN' | null
  sellerName?: string | null
  /** Canonical app path, e.g. `/store/tote` or `/market/<id>`. */
  path: string
  /** The product's visible-review aggregate (average + count). Emitted as an AggregateRating ONLY when
   *  reviewCount > 0; pass null / omit for an unreviewed item so no rating node is faked. */
  aggregateRating?: { ratingValue: number; reviewCount: number } | null
  /** A handful of the product's visible reviews, emitted as nested schema.org Review nodes (capped +
   *  filtered to a real author + body). Omit / [] for an unreviewed item. */
  reviews?: readonly ProductReviewInput[] | null
}) {
  const url = abs(p.path)
  const hasPrice = typeof p.priceCents === 'number' && Number.isFinite(p.priceCents)
  const rating = aggregateRatingNode(p.aggregateRating)
  const reviews = productReviewNodes(p.reviews)
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.title,
    ...(p.description ? { description: p.description } : {}),
    image: [...(p.image ? [absUrl(p.image)] : []), SITE_OG_IMAGE],
    url,
    ...(p.sellerName ? { brand: { '@type': 'Brand', name: p.sellerName } } : {}),
    ...(rating ? { aggregateRating: rating } : {}),
    ...(reviews.length ? { review: reviews } : {}),
    ...(hasPrice
      ? {
          offers: {
            '@type': 'Offer',
            price: ((p.priceCents as number) / 100).toFixed(2),
            priceCurrency: (p.currency ?? 'usd').toUpperCase(),
            availability: p.inStock === false ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock',
            url,
            // A recurring price also carries its period, so "$19" cannot be read as a one-off. `price`
            // stays for consumers that only read the simple field; the specification is what makes the
            // recurrence unambiguous.
            ...(p.billingPeriodCode
              ? {
                  priceSpecification: {
                    '@type': 'UnitPriceSpecification',
                    price: ((p.priceCents as number) / 100).toFixed(2),
                    priceCurrency: (p.currency ?? 'usd').toUpperCase(),
                    unitCode: p.billingPeriodCode,
                  },
                }
              : {}),
            ...(p.sellerName ? { seller: { '@type': 'Organization', name: p.sellerName } } : {}),
          },
        }
      : {}),
  }
}

// ── Space offerings (ItemList of Products) ──────────────────────────────────────
// The services a Space lists on its profile, as an ItemList of Product nodes — the AEO signal an answer
// engine cites for "what does <space> offer / cost". Composed from the shared productSchema builder so
// the Offer shape can't drift. Spaces have no per-offering page, so every Product deep-links to the
// profile's Offerings section anchor. Structurally typed (a subset of SpaceOffering) so lib/jsonld stays
// dependency-light. An offering with no set price ('contact', or none) is emitted as a Service (name +
// blurb + provider), not a Product: Google's Product snippet requires an Offer, a review or a rating,
// and a Product with none is reported as an invalid item (SCAN-792). A 'free' offering is a $0 Offer.
type OfferingSchemaInput = {
  title: string
  blurb?: string
  price?: number
  currency?: string
  priceModel?: 'fixed' | 'from' | 'free' | 'contact'
}

export function spaceOfferingsSchema(
  offerings: readonly OfferingSchemaInput[],
  opts: { slug: string; sellerName?: string | null; listName: string },
) {
  const path = `/spaces/${opts.slug}#offerings`
  const itemListElement = offerings.map((o, i) => {
    // A set price → cents. 'free' is $0; 'contact' or a missing price carries NO price (undefined), and
    // that offering is a Service rather than a Product with no Offer (never a misleading $0).
    const priceCents =
      o.priceModel === 'free'
        ? 0
        : o.priceModel === 'contact' || typeof o.price !== 'number'
          ? undefined
          : Math.round(o.price * 100)
    if (priceCents === undefined) {
      const service = {
        '@type': 'Service',
        name: o.title,
        ...(o.blurb ? { description: o.blurb } : {}),
        ...(opts.sellerName ? { provider: { '@type': 'Organization', name: opts.sellerName } } : {}),
        url: abs(path),
      }
      return { '@type': 'ListItem', position: i + 1, item: service }
    }
    // Nest the Product WITHOUT its own @context (the parent ItemList carries it; a nested @context is
    // redundant in JSON-LD).
    const { '@context': _context, ...product } = productSchema({
      title: o.title,
      description: o.blurb ?? null,
      priceCents,
      currency: o.currency ?? null,
      sellerName: opts.sellerName ?? null,
      path,
    })
    return { '@type': 'ListItem', position: i + 1, item: product }
  })
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: opts.listName,
    numberOfItems: itemListElement.length,
    itemListElement,
  }
}

export function productListSchema(products: { title: string; path: string }[], listName: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: listName,
    numberOfItems: products.length,
    itemListElement: products.map((p, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: abs(p.path),
      name: p.title,
    })),
  }
}

// ── Housing (Accommodation) ─────────────────────────────────────────────────────
// A rental/roommate listing as schema.org/Accommodation. CITY-LEVEL location only
// (addressLocality), never street/coords — same privacy contract as Event (ADR-186).

const ROOM_TYPE_SCHEMA: Record<string, string> = {
  private_room: 'Room',
  shared_room: 'Room',
  entire_place: 'Apartment',
}

export function housingListingSchema(h: {
  title: string
  description?: string | null
  image?: string | null
  city?: string | null
  rentCents?: number | null
  bedrooms?: number | null
  roomType?: string | null
  /** Canonical app path, e.g. `/housing/<id>`. */
  path: string
}) {
  const url = abs(h.path)
  return {
    '@context': 'https://schema.org',
    '@type': h.roomType ? ROOM_TYPE_SCHEMA[h.roomType] ?? 'Accommodation' : 'Accommodation',
    name: h.title,
    ...(h.description ? { description: h.description } : {}),
    image: [...(h.image ? [absUrl(h.image)] : []), SITE_OG_IMAGE],
    url,
    ...(typeof h.bedrooms === 'number' ? { numberOfBedrooms: h.bedrooms } : {}),
    ...(h.city
      ? { address: { '@type': 'PostalAddress', addressLocality: h.city } }
      : { address: { '@type': 'PostalAddress', addressLocality: 'Shared with members' } }),
    ...(h.rentCents && h.rentCents > 0
      ? {
          offers: {
            '@type': 'Offer',
            priceCurrency: 'USD',
            priceSpecification: {
              '@type': 'UnitPriceSpecification',
              price: (h.rentCents / 100).toFixed(2),
              priceCurrency: 'USD',
              unitCode: 'MON',
            },
            url,
          },
        }
      : {}),
  }
}

// ── Podcast (PodcastSeries + PodcastEpisode) ─────────────────────────────────────
// Airwaves (ADR-608): a public Show maps to schema.org/PodcastSeries, one crawlable node per
// podcast an answer engine can cite for "where can I listen to X" and that ties the on-site page
// to the RSS feed (webFeed) so directories + engines resolve them as one series. An Episode maps
// to PodcastEpisode. Every field beyond name/url is OPTIONAL and emitted only when present, so a
// bare Show still yields a valid node; a malformed/empty field is dropped (answer engines silently
// discard a malformed node, which would negate the SEO investment). No member data is exposed.

export function podcastSchema(show: {
  title: string
  description?: string | null
  /** The show's host/author line. */
  author?: string | null
  /** BCP-47 language tag, e.g. 'en'. */
  language?: string | null
  /** The Apple/iTunes category, mapped to schema.org `genre`. */
  category?: string | null
  /** Cover art URL (an arbitrary host), or null. */
  coverUrl?: string | null
  /** The public Show page path, e.g. `/spaces/<slug>/podcasts/<showSlug>`. */
  path: string
  /** The RSS feed URL (absolute) — schema.org `webFeed`, the on-site ⇄ feed link. */
  feedUrl?: string | null
  /** The publishing entity (the Space brand name). */
  publisherName?: string | null
}) {
  const url = abs(show.path)
  const image = [...(show.coverUrl ? [show.coverUrl] : []), SITE_OG_IMAGE]
  return {
    '@context': 'https://schema.org',
    '@type': 'PodcastSeries',
    // A stable entity URI so search + answer engines resolve the Show as one entity across the
    // on-site page and its RSS feed (AIO).
    '@id': url,
    name: show.title,
    url,
    image,
    ...(show.description ? { description: show.description } : {}),
    ...(show.author ? { author: { '@type': 'Person', name: show.author } } : {}),
    ...(show.publisherName
      ? { publisher: { '@type': 'Organization', name: show.publisherName } }
      : {}),
    ...(show.category ? { genre: show.category } : {}),
    ...(show.language ? { inLanguage: show.language } : {}),
    ...(show.feedUrl ? { webFeed: show.feedUrl } : {}),
  }
}

export function podcastEpisodeSchema(ep: {
  title: string
  description?: string | null
  /** The episode's own URL path (its detail page, or the Show page + anchor). */
  path: string
  /** ISO publish date → datePublished. */
  datePublished?: string | null
  /** Duration in SECONDS → an ISO 8601 duration. */
  durationSeconds?: number | null
  /** The playable file URL (the enclosure), emitted as an Audio/VideoObject. */
  mediaUrl?: string | null
  mediaKind?: 'audio' | 'video' | null
  /** Episode artwork URL (an arbitrary host), or null. */
  imageUrl?: string | null
  /** The parent Show, for partOfSeries. */
  series?: { title: string; path: string } | null
}) {
  const url = abs(ep.path)
  const duration =
    typeof ep.durationSeconds === 'number' &&
    Number.isFinite(ep.durationSeconds) &&
    ep.durationSeconds > 0
      ? `PT${Math.round(ep.durationSeconds)}S`
      : null
  const media = ep.mediaUrl
    ? { '@type': ep.mediaKind === 'video' ? 'VideoObject' : 'AudioObject', contentUrl: ep.mediaUrl }
    : null
  return {
    '@context': 'https://schema.org',
    '@type': 'PodcastEpisode',
    name: ep.title,
    url,
    ...(ep.description ? { description: ep.description } : {}),
    ...(ep.datePublished ? { datePublished: ep.datePublished } : {}),
    ...(duration ? { duration } : {}),
    ...(ep.imageUrl ? { image: ep.imageUrl } : {}),
    ...(media ? { associatedMedia: media } : {}),
    ...(ep.series
      ? { partOfSeries: { '@type': 'PodcastSeries', name: ep.series.title, url: abs(ep.series.path) } }
      : {}),
  }
}

