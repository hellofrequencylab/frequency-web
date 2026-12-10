// ── Public events discovery — enrichment + hub data layer ─────────────────────
// Owned by the public events SEO surface. Everything here keeps the SAME privacy
// contract as lib/discover and the public_* RPCs: events expose CITY-LEVEL
// location ONLY (city / region / country), never the venue, street, geog point,
// or the members-only online join URL. ADR-186.
//
// WHY a direct table read (not the public_events RPC): the redaction RPCs added
// in 20240211000000 / 20260612020000 don't project the newer B1 columns
// (attendance_mode, category, is_cancelled, region, country) that the enriched
// schema.org Event and the city × category hubs need. The events SELECT RLS
// (20260612000000 / 20260625010000_standalone_public_events) already restricts
// the anon role to public/unlisted rows, so a cast read that selects ONLY the
// privacy-safe columns is sanctioned. We never SELECT location / street /
// venue_name / geog / online_url here.
//
// That public/unlisted RLS gate is now exactly the gate public_event_by_slug
// carries too (ADR-903), so the enrichment and the RPC row it upgrades resolve
// the same set of events. Before ADR-903 the RPC was the LOOSER of the two: it
// gated no visibility at all, so a circle_only event returned RPC fields here
// with null enrichment.
//
// New columns (attendance_mode / region / country / status) are untyped against
// lib/database.types (we don't regenerate types). Per the repo convention + the
// ADR-246 lint rule, we keep the TYPED public client and cast only the returned
// payload to the explicit row shape — never the client itself.

import { readEventCheckInEnabled } from '@/lib/events/checkin-enabled'
import { createPublicClient } from '@/lib/supabase/public'
import { listReadFailClosed, type PublicEvent } from '@/lib/discover'
import { HOME_TZ, dayInZone } from '@/lib/time/zone'
import {
  DEFAULT_CARDS_PER_SERIES,
  SERIES_COLUMNS,
  SERIES_WIDE_READ,
  collapseSeriesRows,
  seriesUpcomingFloor,
  type SeriesFields,
} from '@/lib/events/series'

// Privacy-safe enrichment fields layered onto a PublicEvent for the schema.org
// Event and the OG image. attendance_mode + is_cancelled drive eventAttendanceMode
// + eventStatus; region/country round out the city-level Place.
// The ONE ticket pricing authority, reused so this surface and the canonical /events/<slug> page
// can never publish two different prices for the same event.
import { ticketFromPriceCents, ticketsSoldOut } from '@/lib/commerce/ticket-projection'
import { eventPayoutReadyOrUnknown } from '@/lib/events/payout-readiness'
import { TICKETING_ENABLED } from '@/lib/events/ticketing'
import { readEventCoverAspect } from '@/lib/events/cover-aspect'
import { getEventHostSpace } from '@/lib/spaces/discovery'
import { getEventHostPerson, type EventHostPerson } from '@/lib/events/host-person'

export type EventEnrichment = {
  /** The person hosting the event (SCAN-1563), absent when none is known. See lib/events/host-person.ts. */
  host_person?: EventHostPerson
  /** `events.organizer_name`: the organizer a listing names before anyone claims it (SCAN-1566). The
   *  member page already prints it ("By <name> · Organizer not on Frequency yet"); the JSON-LD names
   *  it as the organizer only when no Circle, Space or person host is known. */
  organizer_name?: string
  /** The event's own IANA zone (`events.time_zone`, NOT NULL, default 'America/Los_Angeles').
   *
   *  🔴 THIS IS WHAT MAKES THE PUBLISHED `startDate` CARRY THE RIGHT OFFSET (LIVE-199).
   *  `events.starts_at` stores the host's WALL CLOCK as UTC parts, so `eventSchema` has to be told
   *  the zone to turn it back into an instant. `getPublicEventBySlug` (the anon RPC this page
   *  enriches) returns no `time_zone` column, so without this field the JSON-LD fell back to
   *  HOME_TZ and stamped a PACIFIC offset on every event — measured on production 2026-09-07,
   *  where the one Europe/London public event published
   *  `startDate: "2026-09-11T10:33:00-07:00"`: the right wall clock, eight hours off the right
   *  instant, on a crawlable page four days before the event.
   *
   *  WHY IT COMES FROM HERE AND NOT FROM A WIDENED RPC — the same reasoning as `cover_url` below.
   *  This module already reads `events` with the ANON client under RLS; the zone rides along on a
   *  select that was happening anyway. Widening `public_event_by_slug` means a DROP + CREATE on a
   *  SECURITY DEFINER function granted to `anon`, which is a much larger blast radius than the
   *  defect. A row this read cannot see returns nothing here either, so nothing widens. */
  time_zone: string | null
  attendance_mode: 'in_person' | 'online' | 'hybrid'
  is_cancelled: boolean
  category: string
  region: string | null
  country: string | null
  /** `events.currency` as stored (lower-case 'usd' by default). Carried so the Offer is
   *  denominated in the event's own currency instead of a hardcoded USD. */
  currency: string | null
  /** Cheapest active ticket tier in cents, or null when the event is tiered and free. ABSENT
   *  (undefined) when the event has no tiers, which is what keeps eventSchema falling back to
   *  events.price_cents. See the three-state note in lib/jsonld.ts. */
  ticket_from_cents?: number | null
  /** Every active tier exhausted. ABSENT when the event has no tiers — this surface reads anon and
   *  cannot see `event_rsvps`, so RSVP-capacity sold-out is knowable only on the canonical
   *  /events/<slug> page, which supplies it there. Absent is the honest answer, not `false`. */
  is_sold_out?: boolean
  /** Can the person Stripe would pay actually receive this money? ABSENT (undefined) when the read
   *  could not answer, which leaves the Offer exactly as it was; `false` DROPS the Offer entirely
   *  (EVT-PRICE-HONESTY, see the three-state note in lib/jsonld.ts).
   *
   *  🔴 THIS IS THE CRAWL-FACING HALF OF THE SAME RULE THE PAGE FOLLOWS. OWN-074 measured a live
   *  $55 event whose host has no Connect account: unbuyable to everyone, signed in or out, and
   *  still publishing a priced Offer to every search and answer engine. A rich result reaches
   *  people who never open the page, so it is the furthest-travelling copy of the number.
   *
   *  Supplied only for a TICKETS-mode event. In RSVP mode the money is collected at the door
   *  (LIVE-314), so the price is a fact about the event rather than an offer we make. */
  payouts_ready?: boolean
  /** The event's cover as a PUBLIC URL, or null (LIVE-133).
   *
   *  The public event page composed the same EventDetailTemplate as the in-app one and passed no
   *  `cover` at all, so the crawlable half of every event opened on a back link and an H1 while
   *  the in-app half led with the artwork.
   *
   *  🔴 WHY IT COMES FROM HERE AND NOT FROM lib/discover.ts. The row that filed this assumed the
   *  fix was "the same event-media getPublicUrl the in-app page already does" — but the in-app
   *  page uses the ADMIN client, and `public_event_by_slug` (the anon RPC behind
   *  getPublicEventBySlug) returns no cover column at all. Adding one there means a DROP + CREATE
   *  on a SECURITY DEFINER function granted to `anon` — the same function that, before ADR-903,
   *  served private events to anonymous callers. That is not a cover change.
   *
   *  This module already reads `events` directly with the ANON client, so RLS is the gate and the
   *  cover rides along on a select this page was making anyway — no migration, no new surface, and
   *  no widening of what anon may see: a row this read cannot see returns nothing here either.
   *  `getPublicUrl` builds a string and needs no privileges. */
  cover_url?: string | null
  /** The operator's focal point ("x% y%") from events.theme, so the public crop matches the
   *  in-app one instead of defaulting to centre. */
  cover_focus?: string | null
  /** The cover's intrinsic width / height from events.theme.coverAspect (ADR-1248), so the public
   *  poster band takes the cover's own shape exactly as the in-app one does. Null when unmeasured. */
  cover_aspect?: number | null
  /** The networked Space hosting this event, for the "Hosted by" link and the Event's `organizer`
   *  (SCAN-1272). ABSENT when the event has no Space, or its Space is private or standalone.
   *  Measured on production 2026-11-19: 212 of 256 public Event nodes named no organizer, because
   *  only a Circle host was ever published and most events are hosted by a Space. */
  host_space?: { slug: string; name: string }
  /** The host's check-in switch (events.theme, readEventCheckInEnabled), so the public page's countdown shows only
   *  when the member page's does. */
  check_in_enabled?: boolean
}

export type EnrichedPublicEvent = PublicEvent & EventEnrichment

// A row from the privacy-safe direct read. NOTE: deliberately omits
// location / street / venue_name / geog / online_url.
type SafeEventRow = {
  id: string
  slug: string
  title: string
  description: string | null
  starts_at: string
  ends_at: string | null
  /** See EventEnrichment.time_zone — the hub rows carry it for the same reason. */
  time_zone: string | null
  city: string | null
  region: string | null
  country: string | null
  attendance_mode: string | null
  is_cancelled: boolean | null
  category: string | null
  price_cents: number | null
  currency: string | null
}

const SAFE_COLUMNS =
  `id, slug, title, description, starts_at, ends_at, time_zone, city, region, country, attendance_mode, is_cancelled, category, price_cents, currency, ${SERIES_COLUMNS}`

function normalizeMode(mode: string | null): EventEnrichment['attendance_mode'] {
  return mode === 'online' || mode === 'hybrid' ? mode : 'in_person'
}

function toEnriched(r: SafeEventRow): EnrichedPublicEvent {
  return {
    id: r.id,
    slug: r.slug,
    title: r.title,
    description: r.description,
    starts_at: r.starts_at,
    ends_at: r.ends_at,
    time_zone: r.time_zone,
    city: r.city,
    // The hub list doesn't render the hosting circle, so the circle fields stay
    // null here (the detail page enriches the RPC row, which carries the circle).
    circle_id: null,
    circle_name: null,
    price_cents: r.price_cents,
    attendance_mode: normalizeMode(r.attendance_mode),
    is_cancelled: r.is_cancelled ?? false,
    category: r.category ?? 'gathering',
    region: r.region,
    country: r.country,
    currency: r.currency,
  }
}

// Read the privacy-safe enrichment for a single event by slug. Returns null when
// the slug isn't a readable public/unlisted event. Used to upgrade the RPC-backed
// PublicEvent on the detail page to an EnrichedPublicEvent for the JSON-LD.
export async function getEventEnrichment(slug: string): Promise<EventEnrichment | null> {
  const supabase = createPublicClient()
  const { data } = await supabase
    .from('events')
    .select('id, time_zone, attendance_mode, is_cancelled, category, region, country, currency, cover_image_path, theme, host_id, host_space_id, join_mode, price_cents, organizer_name')
    .eq('slug', slug)
    .limit(1)
    .maybeSingle()
  if (!data) return null
  const r = data as unknown as Pick<
    SafeEventRow,
    'time_zone' | 'attendance_mode' | 'is_cancelled' | 'category' | 'region' | 'country' | 'currency'
  > & {
    id: string
    cover_image_path: string | null
    theme: unknown
    // The PAYEE inputs (ADR-819) + the join model (ADR-826), so this can answer whether the Offer
    // below is one we could honour. Same anon read, four more columns; none of them is published.
    host_id: string | null
    host_space_id: string | null
    join_mode: string | null
    price_cents: number | null
    organizer_name: string | null
  }

  // The cover, as a public URL. `getPublicUrl` is pure string construction — no request, no
  // privileges — so it is safe on the anon client. A null path yields null, not a broken <img>.
  const coverUrl = r.cover_image_path
    ? (supabase.storage.from('event-media').getPublicUrl(r.cover_image_path).data?.publicUrl ?? null)
    : null
  // events.theme is a free-form jsonb bag; read the one key we want and ignore the rest.
  const coverFocus =
    r.theme && typeof r.theme === 'object' && typeof (r.theme as Record<string, unknown>).coverFocus === 'string'
      ? ((r.theme as Record<string, string>).coverFocus)
      : null

  // A ticketed event prices on its ACTIVE TIERS, not events.price_cents (null for them), so the
  // schema.org Offer published "free" for every tier-priced event. The tier read is anon-safe:
  // event_ticket_types' SELECT policy scopes rows to events the caller can already see, and this
  // returns only an aggregate price. FAIL-SOFT — no tiers (or an unreadable read) simply omits the
  // field, which restores the events.price_cents fallback rather than asserting a wrong price.
  // `quantity`/`sold` ride along on the SAME read that prices the tiers, so knowing whether the
  // event is still buyable costs no extra round trip on a route we want statically rendered.
  const { data: tierRows } = await supabase
    .from('event_ticket_types')
    .select('pricing_mode, price_cents, min_cents, suggested_cents, quantity, sold')
    .eq('event_id', r.id)
    .eq('active', true)
  const tiers = (tierRows ?? []) as unknown as (Parameters<typeof ticketFromPriceCents>[0][number] &
    Parameters<typeof ticketsSoldOut>[0][number])[]

  // MAY WE PUBLISH AN OFFER? (EVT-PRICE-HONESTY.) Only asked of a TICKETS-mode priced event, where
  // the number is an offer to take money rather than a door price (ADR-826, LIVE-314), and only
  // PUBLISHED when the read actually answered -- `null` leaves the Offer as it was rather than
  // stripping the price out of every rich result the first time this runs without a service key.
  const fromCents = tiers.length > 0 ? ticketFromPriceCents(tiers) : (r.price_cents ?? null)
  const ticketsMode = TICKETING_ENABLED && !!fromCents && fromCents > 0 && (r.join_mode ?? 'auto') !== 'rsvp'
  const payoutsReady = ticketsMode
    ? await eventPayoutReadyOrUnknown({ id: r.id, host_id: r.host_id, host_space_id: r.host_space_id })
    : null

  // THE HOSTING SPACE (SCAN-1272). The explicit host wins, else the placement Space, the same order
  // the member page attributes in (ADR-800/819). Only a networked Space is named.
  // Read by event id on the service side, so this module's anon select stays exactly as it was.
  // THE HOSTING PERSON (SCAN-1563): the organizer when no Circle or Space is named, and always the
  // performer. Read in parallel with the Space; both are fail-soft.
  const [hostSpace, hostPerson] = await Promise.all([getEventHostSpace(r.id), getEventHostPerson(r.host_id)])

  return {
    ...(hostSpace ? { host_space: hostSpace } : {}),
    ...(hostPerson ? { host_person: hostPerson } : {}),
    ...(r.organizer_name?.trim() ? { organizer_name: r.organizer_name.trim() } : {}),
    time_zone: r.time_zone,
    attendance_mode: normalizeMode(r.attendance_mode),
    is_cancelled: r.is_cancelled ?? false,
    category: r.category ?? 'gathering',
    region: r.region,
    country: r.country,
    currency: r.currency,
    cover_url: coverUrl,
    cover_focus: coverFocus,
    cover_aspect: coverUrl ? readEventCoverAspect(r.theme) : null,
    check_in_enabled: readEventCheckInEnabled(r.theme),
    ...(tiers.length > 0
      ? { ticket_from_cents: ticketFromPriceCents(tiers), is_sold_out: ticketsSoldOut(tiers) }
      : {}),
    ...(payoutsReady === null ? {} : { payouts_ready: payoutsReady }),
  }
}

// ── City × category hubs ──────────────────────────────────────────────────────
// Indexable hubs whose value is unique DATA, not boilerplate (EVENTS-REWORK SEO).
// The catalog below maps hub slugs onto the REAL event vocabulary — the ten
// CATEGORY_OPTIONS values in lib/events/options.ts, the one source — plus a
// member-facing label and the plain nouns the hub copy composes with. Slugs are
// lowercase + hyphenated so a URL stays clean and stable.
//
// NOTE: events.category is NOT backed by a DB CHECK constraint (verified against
// prod, 2026-07-28 — the column is plain `text default 'gathering'`). The
// server-side validation against CATEGORY_VALUES is the only gate, so an
// off-list value CAN exist in a row. categoryForValue() below drops any value
// without a hub, which correctly keeps junk out of the index — but it equally
// hides a REAL category this catalog forgot, which is exactly how six of the ten
// went missing from the hub index and app/sitemap.ts before 2026-07-28.
// scripts/check-vocab.mjs (CI, `pnpm check:vocab`) now asserts this catalog and
// lib/events/options.ts agree in BOTH directions, so that drift fails the build.

export type EventCategory = {
  /** URL slug, e.g. "movement". */
  slug: string
  /** The events.category value(s) this hub collects. */
  values: string[]
  /** Member-facing plural label, e.g. "Movement". */
  label: string
  /** A plain, voice-compliant plural noun for copy, e.g. "movement sessions". */
  noun: string
  /** The singular of `noun` (kept explicit so we never mangle "ceremonies"). */
  nounSingular: string
}

// One hub per real category — every `values` key is a live CATEGORY_OPTIONS
// value, and every CATEGORY_OPTIONS value has a hub (check:vocab holds both
// directions). Labels + nouns pass CONTENT-VOICE (plain, no hype, no em dashes);
// names stay NAMING-compliant (Circle keeps its capital, "Event" stays generic).
export const EVENT_CATEGORIES: EventCategory[] = [
  { slug: 'gatherings', values: ['gathering'], label: 'Gatherings', noun: 'gatherings', nounSingular: 'gathering' },
  { slug: 'movement', values: ['movement'], label: 'Movement', noun: 'movement sessions', nounSingular: 'movement session' },
  { slug: 'ceremony', values: ['ceremony'], label: 'Ceremony', noun: 'ceremonies', nounSingular: 'ceremony' },
  { slug: 'circle-rituals', values: ['circle_ritual'], label: 'Circle Rituals', noun: 'Circle rituals', nounSingular: 'Circle ritual' },
  { slug: 'learning', values: ['learning'], label: 'Learning', noun: 'learning sessions', nounSingular: 'learning session' },
  { slug: 'social', values: ['social'], label: 'Social', noun: 'social gatherings', nounSingular: 'social gathering' },
  { slug: 'service', values: ['service'], label: 'Service', noun: 'service projects', nounSingular: 'service project' },
  { slug: 'meetups', values: ['external_meetup'], label: 'Meetups', noun: 'meetups', nounSingular: 'meetup' },
  { slug: 'retreats', values: ['retreat'], label: 'Retreats', noun: 'retreats', nounSingular: 'retreat' },
  { slug: 'online', values: ['online'], label: 'Online', noun: 'online gatherings', nounSingular: 'online gathering' },
]

export function getCategoryBySlug(slug: string): EventCategory | undefined {
  return EVENT_CATEGORIES.find((c) => c.slug === slug)
}

// A city slug is the city name lowercased with spaces → hyphens. Round-trips
// through the event's own `city` text (which is what we display anyway).
export function citySlug(city: string): string {
  return city.trim().toLowerCase().replace(/\s+/g, '-')
}

export function cityFromSlug(slug: string): string {
  // Title-case each hyphen-separated token; good enough for display + matching.
  return slug
    .split('-')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ')
}

// Pull every readable upcoming public event with the privacy-safe columns. Used
// to build the hubs and their static params. RLS limits anon to public/unlisted;
// we additionally filter to published, non-cancelled, upcoming, public.
async function getUpcomingSafeEvents(
  limit = SERIES_WIDE_READ,
  perSeries = DEFAULT_CARDS_PER_SERIES,
): Promise<EnrichedPublicEvent[]> {
  const supabase = createPublicClient()
  // Wall-clock floor in the community's zone: starts_at is the host's local time kept as UTC parts,
  // so a raw instant hides tonight's gathering from every hub after 5pm Pacific. One value for the
  // query and the fold.
  const floor = seriesUpcomingFloor(dayInZone(new Date(), HOME_TZ))
  // A failed read is REPORTED as failed (LIVE-331): a database answer logs and resolves `[]`, a
  // transport failure throws `TransientReadError` after the same retry ladder every other discover
  // read uses, so the hub pages and app/sitemap.ts never cache "no city has an upcoming event"
  // for an hour on the strength of an edge that could not reach PostgREST. The thunk builds a
  // fresh query per attempt.
  const rows = await listReadFailClosed<SafeEventRow & SeriesFields>('discover_event_hubs', () =>
    supabase
      .from('events')
      .select(SAFE_COLUMNS)
      .eq('visibility', 'public')
      .eq('status', 'published')
      .eq('is_cancelled', false)
      .is('removed_at', null) // LIVE-3435: a removed event never lists (its page 404s)
      .gte('starts_at', floor)
      .order('starts_at', { ascending: true })
      // NOT seriesFetchLimit: this cap is GLOBAL (the community's whole upcoming public set), not a
      // display count, so rows past it are dropped by the database before any fold can run. The
      // number is unchanged; SERIES_WIDE_READ just says what it is.
      .limit(limit),
  )
  // FOLD BEFORE toEnriched. EnrichedPublicEvent does not carry the recurrence columns, so a fold
  // after the map is a silent no-op. One weekly series used to publish ~9 near-identical hub cards
  // and ~9 schema.org Event nodes; now it publishes its next `perSeries` dates.
  return collapseSeriesRows(rows, { upcomingFrom: floor, perSeries }).map(toEnriched)
}

// The set of (city, category) pairs that actually have ≥1 upcoming public event,
// with their event lists. This is what makes a hub indexable: a live list of real
// events, never an empty boilerplate facet (low-value facets are kept out of
// crawl — see app/sitemap.ts + app/robots.ts).
export type CityCategoryHub = {
  city: string
  citySlug: string
  category: EventCategory
  events: EnrichedPublicEvent[]
}

// LOUD DROP-THROUGH WARNING: an event whose stored category matches no hub row is
// EXCLUDED from the hub index and therefore from app/sitemap.ts, with no error and
// no log. That is the right call for junk (events.category has no DB CHECK, so an
// off-list value can exist) — and exactly why the catalog above must cover every
// real vocabulary value. check:vocab fails CI if it stops doing so.
function categoryForValue(value: string): EventCategory | undefined {
  return EVENT_CATEGORIES.find((c) => c.values.includes(value))
}

export async function getCityCategoryHubs(): Promise<CityCategoryHub[]> {
  const events = await getUpcomingSafeEvents()
  const byKey = new Map<string, CityCategoryHub>()

  for (const e of events) {
    if (!e.city) continue // city-less events can't anchor a city hub
    const category = categoryForValue(e.category)
    if (!category) continue // category without a hub stays out of the index
    const cSlug = citySlug(e.city)
    const key = `${cSlug}::${category.slug}`
    const hub =
      byKey.get(key) ??
      ({ city: e.city, citySlug: cSlug, category, events: [] } satisfies CityCategoryHub)
    hub.events.push(e)
    byKey.set(key, hub)
  }

  return [...byKey.values()]
}

/** The region and country a city's events agree on: the most common non-null value of each among
 *  the hub-enriched events. The city name itself comes from `city` text with no state attached, so
 *  the city landing pages borrow the qualifier from the events (SCAN-810); a city with no event
 *  that names a region gets neither key, never a guess. Pure, so it is unit-testable. */
export function cityRegion(
  events: readonly Pick<EnrichedPublicEvent, 'region' | 'country'>[],
): { region?: string; country?: string } {
  const mode = (key: 'region' | 'country'): string | undefined => {
    const counts = new Map<string, number>()
    for (const e of events) {
      const v = e[key]?.trim()
      if (v) counts.set(v, (counts.get(v) ?? 0) + 1)
    }
    let best: string | undefined
    let n = 0
    for (const [v, c] of counts) if (c > n) [best, n] = [v, c]
    return best
  }
  const region = mode('region')
  const country = mode('country')
  return { ...(region ? { region } : {}), ...(country ? { country } : {}) }
}

// One hub by its URL params. Returns null when the pair has no live events so the
// route can 404 rather than render an empty, low-value facet page.
export async function getCityCategoryHub(
  city: string,
  category: string,
): Promise<CityCategoryHub | null> {
  const cat = getCategoryBySlug(category)
  if (!cat) return null
  const wantCity = citySlug(city)
  const hubs = await getCityCategoryHubs()
  return hubs.find((h) => h.citySlug === wantCity && h.category.slug === cat.slug) ?? null
}
