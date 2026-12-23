// The /events index data layer. Everything the Events Catalog needs — operator
// content, the viewer's scope (circles + home geocell + role flags), the hybrid
// circle+public event union, RSVP counts, the faceted + sorted card list, the map
// pins, and the For-You gate — assembled in ONE place so the page just renders it.
// Pure server read; extracted verbatim from app/(main)/events/page.tsx so behavior
// is unchanged (mirrors lib/circles/index-data.ts).

import { formatDateShort } from '@/lib/format-date'
import { cardPhotoPath } from '@/lib/events/card-photo'
import type { HostSpaceEmbed } from '@/lib/events/platform-credit'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCachedViewerProfile } from '@/lib/auth'
import { eventLocationFilter, NEAR_OPTIONS } from '@/lib/events/location-filter'
import { posterSignedUrlMap } from '@/lib/events/poster-media'
import { readEventCoverFocus } from '@/lib/events/cover-focus'
import { listableOnly } from '@/lib/events/market-listing'
import { pointFromGeog } from '@/lib/events/geo'
import { withholdsAddress } from '@/lib/events/location-intent'
import { cityLine } from '@/lib/events/visible-location'
import { approximatePoint } from '@/lib/maps/approximate'
import { eventsListingHorizonDays } from '@/lib/platform-flags'
import { resolvePageContent } from '@/lib/page-content'
import { HOME_TZ, dayInZone } from '@/lib/time/zone'
import { CATEGORY_OPTIONS, ENERGY_OPTIONS as SHARED_ENERGY_OPTIONS, PACE_LABEL } from '@/lib/events/options'
import { collapseSeries, onePerSeries, SERIES_WIDE_READ } from '@/lib/events/series'
import { goingCountsByEvent } from '@/lib/events/going-counts'
import { tierSummariesByEvent, priceLabelFromSummary } from '@/lib/events/tier-prices'
import { eventPayoutReadyMap } from '@/lib/events/payout-readiness'
import { buyerMaySeePrice } from '@/lib/events/ticket-eligibility'
import { TICKETING_ENABLED } from '@/lib/events/ticketing'
import { getSeriesDisplayConfig } from '@/lib/events/series-config'
import type { CatalogFacet, SortOption } from '@/lib/events/catalog-types'
import type { EventMapPin } from '@/components/events/events-map'
import type { Json } from '@/lib/database.types'
import { lowListedSpaceIds } from '@/lib/spaces/listed-low'

export type EventRow = {
  id: string
  title: string
  slug: string
  location: string | null
  starts_at: string
  ends_at: string | null
  is_cancelled: boolean
  /** Operator-Featured (events.featured_at) — badge it as a curated pick. */
  featured_at?: string | null
  scope_id: string
  scope_type: string
  // P0 taxonomy + capacity + geo + price (newer than the generated DB types —
  // read via the untyped-client cast, the repo convention for not-yet-regenerated
  // columns; see lib/events/geocode.ts, capacity.ts, matching.ts).
  category: string | null
  energy_tag: string | null
  capacity: number | null
  attendance_mode: string | null
  price_cents: number | null
  cover_image_path: string | null
  // The host-picked presentation bag (events.theme jsonb). Only `coverFocus` is read here — the
  // cover's focal point, resolved into the `coverFocus` map below so the cards crop exactly like
  // the detail hero. `heroHeight` (the other key) is a detail-page concern.
  theme?: Json | null
  // Recurrence (ADR-007): the cadence on an anchor, and parent_event_id on a materialised
  // occurrence. Either marks the card with a "Repeats weekly" line so a series reads as
  // recurring at a glance. Newer than the generated DB types -> untyped-client cast.
  recurrence_type?: string | null
  recurrence_until?: string | null
  /** The RRULE value (ADR-1299). Null on a pre-rule row; the card's cadence line falls back to
   *  what `recurrence_type` means, resolved against `starts_at`. */
  recurrence_rule?: string | null
  parent_event_id?: string | null
  // The original scanned poster (events.poster_path) — the card's header-image fallback when
  // there's no uploaded cover. Lives in the PRIVATE network-contacts bucket, so it serves via a
  // short-lived signed URL (mirrors the detail page), not the public event-media URL.
  poster_path?: string | null
  // Set on standalone public events surfaced by the nearby union (ADR-254): the
  // distance from the viewer's fuzzed home to the EVENT's own geocoded point, in
  // metres. Circle events leave this null (their distance is circle-anchored).
  distance_m?: number | null
  // True for events surfaced by the public-nearby union, not the viewer's circles
  // (ADR-254). Drives the `Public` provenance chip on the card.
  is_public_standalone?: boolean
  // The event's OWN geocoded point (events.geog). PostgREST returns a PostGIS geography
  // as an EWKB hex STRING (or, in some setups, a GeoJSON object) — decode it with
  // pointFromGeog. Used to plot standalone public events (no hosting circle) at their spot.
  geog?: unknown
  /** ADR-825: the host withheld the address. The card shows the city line and the pin is coarsened. */
  hide_address?: boolean | null
  city?: string | null
  region?: string | null
  /** Set by the loader (SCAN-1005): the flag OR the host's own words withhold the address. */
  address_hidden?: boolean
  // The PAYEE inputs (ADR-819) + the join model (ADR-826), read so the card can answer "may we
  // name a price here?" before it prints one. A space-hosted event pays the space OWNER, not the
  // organizer, and an RSVP-mode price is collected at the door rather than through checkout --
  // see `buyerMaySeePrice` in lib/events/ticket-eligibility.ts. Newer than the generated DB types
  // -> read through the untyped client, the repo convention above.
  host_id?: string | null
  host_space_id?: string | null
  join_mode?: string | null
  host: { id: string; display_name: string; handle: string } | null
  // The hosting Space's name, so a card credits the chapter rather than the person (eventHostLabel).
  host_space?: (HostSpaceEmbed & { brand_logo_url?: string | null }) | null
}

// Library taxonomy (events.category) — the discovery facet, Eventbrite-style. Read from the ONE
// vocabulary source (lib/events/options.ts); this file used to inline a near-copy with drifted
// label casing, which is exactly the drift check:vocab now fails the build on.

// Attendance mode (events.attendance_mode) — the Format facet (EVENTS-DESIGN §3.2).
const FORMAT_OPTIONS: { value: string; label: string }[] = [
  { value: 'in_person', label: 'In person' },
  { value: 'online', label: 'Online' },
  { value: 'hybrid', label: 'In person + online' },
]

// Date-range bands (EVENTS-DESIGN §3.2). Resolved server-side to a starts_at
// window against `now`, so the result stays shareable and honest.
const DATE_OPTIONS: { value: string; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'This week' },
  { value: 'weekend', label: 'This weekend' },
  { value: 'month', label: 'This month' },
]

// Price (events.price_cents; NULL or 0 = free, >0 = paid). Two honest buckets.
const PRICE_OPTIONS: { value: string; label: string }[] = [
  { value: 'free', label: 'Free' },
  { value: 'paid', label: 'Paid' },
]

// The Pace facet (events.energy_tag): the shared options minus the blank "not sure yet".
const ENERGY_OPTIONS: { value: string; label: string }[] = SHARED_ENERGY_OPTIONS.filter((o) => o.value)

// "Has spots" — the only real scarcity signal: capacity IS NULL (unlimited) OR
// fewer 'going' than capacity. One option toggles the facet on/off via the URL.
const SPOTS_OPTIONS: { value: string; label: string }[] = [
  { value: '1', label: 'Has open spots' },
]

// NEAR_OPTIONS in lib/events/location-filter.ts are measured from the viewer's privacy-fuzzed home geocell (~1.1km
// grid, ADR-186 — never an exact coordinate). For standalone public events the
// distance is viewer → EVENT's own geocoded point (eventDistanceM); for
// circle events it falls back to viewer → hosting circle. Only shown when the
// viewer has a home location set.
// Sort menu (EVENTS-DESIGN §3.2). Distance only when a home location is set;
// Relevance only when a search is active — both gated in the page below.
const SORT_DATE: SortOption = { value: 'date', label: 'Soonest' }
const SORT_DISTANCE: SortOption = { value: 'distance', label: 'Nearest' }
const SORT_POPULARITY: SortOption = { value: 'popularity', label: 'Most going' }
const SORT_RELEVANCE: SortOption = { value: 'relevance', label: 'Best match' }

// Great-circle distance in km (haversine) — good enough for banded facets.
function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

/**
 * PURE. Metres from the viewer's home to a standalone event's own point, or null when either is unknown.
 * Read from the row in hand: the old nearby_events call ran as the member, who may no longer read
 * events.geog (20270330000000), so it failed on every load and no public event had a distance (LIVE-4709).
 * A withheld address is measured from the same blurred cell its map pin uses, never the exact point.
 */
export function eventDistanceM(
  e: { id: string; geog?: unknown; address_hidden?: boolean; attendance_mode?: string | null },
  home: { lat: number; lng: number } | null,
): number | null {
  const point = home && e.attendance_mode !== 'online' ? pointFromGeog(e.geog) : null
  if (!home || !point) return null
  const from = e.address_hidden ? approximatePoint(point.lat, point.lng, e.id) : point
  return from ? distanceKm(home.lat, home.lng, from.lat, from.lng) * 1000 : null
}

// Resolve a Date-range facet value to an inclusive [from, to] starts_at window.
// Returns null bounds when the facet is off (the page's default 60-day horizon
// then applies). All maths is local to the passed `now` so it stays a pure helper.
//
// starts_at stores the event's WALL-CLOCK as UTC parts and the filter compares it via
// `new Date(e.starts_at)`, so the window must be the COMMUNITY's calendar days expressed
// the same way (their Y-M-D as UTC parts) — exactly how `listableFrom` below builds the
// listing floor. The old version built it from now.getDate(), the SERVER's calendar (UTC
// on Vercel): from ~5pm PT, "today" meant tomorrow — tonight's events vanished from
// ?date=today while tomorrow's passed with cards reading "Tomorrow at …", and the
// week/weekend bands shifted a day the same way. UTC-parts day arithmetic is DST-free.
export function dateRangeWindow(value: string | undefined, now: Date): { from: Date; to: Date } | null {
  if (!value) return null
  const dayMs = 24 * 60 * 60 * 1000
  const startOfDay = new Date(`${dayInZone(now, HOME_TZ)}T00:00:00.000Z`)
  const shift = (d: Date, days: number) => new Date(d.getTime() + days * dayMs)
  const endOfDay = (d: Date) => new Date(d.getTime() + dayMs - 1)
  if (value === 'today') return { from: startOfDay, to: endOfDay(startOfDay) }
  if (value === 'week') {
    // Through the end of the current week (Sunday-based, matching the locale grid).
    // getUTCDay is the wall-clock date's own weekday (the parts ARE the community day).
    const dow = startOfDay.getUTCDay() // 0 = Sun
    return { from: startOfDay, to: endOfDay(shift(startOfDay, 6 - dow)) }
  }
  if (value === 'weekend') {
    // Saturday + Sunday of the current week.
    const dow = startOfDay.getUTCDay()
    const sat = shift(startOfDay, (6 - dow + 7) % 7)
    // Sunday is the last day of this weekend, not the first day of an eight-day window.
    const sun = dow === 0 ? startOfDay : shift(sat, 1)
    // If today is already the weekend, start from today, not next Saturday.
    const from = dow === 0 || dow === 6 ? startOfDay : sat
    return { from, to: endOfDay(sun) }
  }
  if (value === 'month') {
    const [y, m] = dayInZone(now, HOME_TZ).split('-').map(Number)
    const end = new Date(Date.UTC(y, m, 0)) // last day of the community month, as UTC parts
    return { from: startOfDay, to: endOfDay(end) }
  }
  return null
}

// Relative "when" — "Tomorrow at 3pm" / "Friday at 3pm" / "Jun 24 at 3pm".
// `now` is passed in so this stays a pure helper (no clock read at render).
export function formatWhen(iso: string, now: Date) {
  const d = new Date(iso)
  // starts_at holds the event's wall-clock as UTC PARTS — render those parts (timeZone:'UTC')
  // so the time reads as the event's own local time on any server/browser zone. The day
  // label ("Today"/"Tomorrow") is relative to today in the community's HOME zone.
  const opts: Intl.DateTimeFormatOptions =
    d.getUTCMinutes() === 0 ? { hour: 'numeric', timeZone: 'UTC' } : { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }
  const time = d.toLocaleTimeString('en-US', opts).replace(' ', '').toLowerCase()
  const eventDay = iso.slice(0, 10) // YYYY-MM-DD of the stored wall-clock
  const todayDay = dayInZone(now, HOME_TZ)
  const days = Math.round((Date.parse(`${eventDay}T00:00:00Z`) - Date.parse(`${todayDay}T00:00:00Z`)) / (24 * 60 * 60 * 1000))
  if (days === 0) return `Today at ${time}`
  if (days === 1) return `Tomorrow at ${time}`
  if (days > 1 && days < 7) return `${d.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })} at ${time}`
  return `${formatDateShort(d, 'UTC')} at ${time}`
}

// Coded defaults for the operator-editable content (ADR-180) — shared by the
// page header and the SEO metadata below.
export const CONTENT_FALLBACK = {
  title: 'Events in North County San Diego',
  description:
    'Find events in North County San Diego, paid and free, hosted by local Circles and community hosts. Browse by category, then RSVP or grab a ticket.',
}

/** Whether the viewer has ADDED any event — hosts/owns a published one OR has a poster draft.
 *  Drives the Manage + My drafts actions on the member's own /events home (owner rule: they appear
 *  only once the user has added an event; Add Event always shows to an eligible signed-in member).
 *  Pure so it unit-tests cleanly. FAIL-SAFE: a null count (an out/read error) reads as "none", so the
 *  actions stay hidden rather than falsely shown. */
export function computeUserHasEvents(hostedOrPostedCount: number | null): boolean {
  return (hostedOrPostedCount ?? 0) > 0
}

const FACET_KEYS = ['category', 'format', 'date', 'price', 'energy', 'spots', 'near'] as const
export type FacetKey = (typeof FACET_KEYS)[number]
export type FacetCounts = Record<string, Record<string, number>>

/** Per facet option, how many cards the list would draw with that option chosen and every other
 *  active facet left as it is; `''` is the facet cleared. Pure: the caller hands it the predicate
 *  (`passes(row, { key, value })`) and the counter (the list's own series fold), so the numbers are
 *  the list's numbers by construction. */
export function countFacetOptions<T>(
  rows: T[],
  facets: { key: FacetKey; values: string[] }[],
  passes: (row: T, over: { key: FacetKey; value: string | null }) => boolean,
  count: (rows: T[]) => number,
): FacetCounts {
  const out: FacetCounts = {}
  for (const f of facets) {
    const per: Record<string, number> = { '': count(rows.filter((r) => passes(r, { key: f.key, value: null }))) }
    for (const v of f.values) per[v] = count(rows.filter((r) => passes(r, { key: f.key, value: v })))
    out[f.key] = per
  }
  return out
}

export interface EventsIndexParams {
  q?: string
  category?: string
  format?: string
  date?: string
  price?: string
  energy?: string
  spots?: string
  near?: string
  sort?: string
}

export interface EventsIndexData {
  /** Operator-editable header content (ADR-180), falling back to the coded defaults. */
  content: {
    title: string
    description: string
    /** Intro copy under the hero (page_content.body, ADR-1284); inherits down the cascade. */
    body: string | null
    heroImage: string | null
    ctaLabel: string | null
    ctaHref: string | null
  }
  /** Resolved `now` — passed to the card + For-You lane so render does no clock read. */
  nowDate: Date
  myProfileId: string | null
  myCircles: { id: string; name: string }[]
  /** The viewer's RSVP'd events (sorted), the soonest-first remainder, and the map pins. */
  goingEvents: EventRow[]
  sortedEvents: EventRow[]
  mapPins: EventMapPin[]
  circleNames: Record<string, string>
  coverUrls: Record<string, string>
  /** Per-event cover focal point (CSS object-position), keyed like `coverUrls` — the SAME value
   *  the detail hero applies, so cards and the page crop the photo identically. */
  coverFocus: Record<string, string>
  rsvpCounts: Record<string, number>
  /** Per-event price stat for the card — "Free" / "$X" / "From $X". */
  /** The card's price stat, or `null` where naming one would be an offer we cannot honour
   *  (EVT-PRICE-HONESTY). `null` is not "Free": a card renders no price stat at all. */
  priceLabels: Record<string, string | null>
  myRsvps: Set<string>
  /** Empty-state branching: any active facet, and whether the viewer has any scope. */
  filtering: boolean
  hasAnyScope: boolean
  /** Whether the viewer has added any event (hosts/owns one OR has a draft) — gates the Manage +
   *  My drafts actions on their own /events home (they appear only once they have added one). */
  userHasEvents: boolean
  /** Whether the streamed "For you" lane could have content (gates the Suspense). */
  showForYou: boolean
  /** Toolbar inputs. */
  facets: CatalogFacet[]
  sortOptions: SortOption[]
  /** Cards each facet option would draw, keyed `facetCounts[paramKey][value]`; `''` is the
   *  facet cleared (the "All" tab). Only shown facets are counted. */
  facetCounts: FacetCounts
  /** Every matching, uncancelled date (unfolded), soonest first: the month grid's rows. */
  calendarEvents: EventRow[]
  /** The member's home base as they named it (or their city); null when unset or signed out. */
  homeLabel: string | null
  /** Whether a home location is set (Distance and Nearest exist only then). */
  hasHome: boolean
}

/** Assemble everything the /events Catalog renders, from the URL facets. */
export async function getEventsIndexData(params: EventsIndexParams): Promise<EventsIndexData> {
  const { q, category, format, date, price, energy, spots } = params
  const query = (q ?? '').trim()
  const admin = createAdminClient()

  // The SETTINGS WAVE starts first, before anything about the viewer is known: none of its five
  // reads depends on who is looking, so it overlaps the viewer chain below instead of queueing
  // behind it (EVT-SPEED, 2026-11-17: every serial round trip from the function to the database
  // was measured at 80 to 130 ms on production, so a wave that waits is a wave the page pays for).
  // Awaited further down, where its values are first used.
  const settingsP = Promise.all([
    // Operator-editable page header (ADR-180) — falls back to the coded defaults.
    resolvePageContent('/events', CONTENT_FALLBACK),
    // How many cards one repeating series may occupy here (ADR-897). Operator-tunable with no
    // deploy (/admin/events > Repeating events); zero configuration is DEFAULT_CARDS_PER_SERIES = 3,
    // and a failed settings read returns the same 3, so the knob can only ever show fewer
    // duplicates, never an empty index. Read ONCE per surface, at the top of the loader, never
    // per row.
    getSeriesDisplayConfig(),
    // THE QUERY GATE: the listing horizon the event reads are built from.
    eventsListingHorizonDays(),
  ])

  // The request-cached identity the member layout already resolved (lib/auth.ts): the auth user and
  // the viewer's profile row are both memoized per request, so this costs no round trip on a member
  // page. Before EVT-SPEED this loader made its own `auth.getUser()` (a network call to Supabase
  // Auth), then a profiles read by auth id, then memberships, then circles: four round trips in
  // series in front of every event query. Now the two viewer-specific reads below run together.
  void settingsP.catch(() => undefined) // awaited below; this only keeps an early rejection handled
  const nowDate = new Date()

  // ── The query gate: started at the top of the loader ───────────────────────────
  // The listing horizon, the only setting the event reads are built from. It is keyed on a constant,
  // so it resolves concurrently and overlaps the viewer chain (EVT-SPEED). The header content and the
  // series config resolve beside it in the same wave (SCAN-303 pins them to ONE Promise.all); the
  // PUBLIC read below starts the moment it lands, before the viewer is awaited (PERF-008).
  const [
    { title: pageTitle, description: pageDescription, body: pageBody, heroImage, ctaLabel, ctaHref },
    { cardsPerSeries },
    horizonDays,
  ] = await settingsP

  // THE LISTING HORIZON — operator-set, and UNCAPPED by default (owner ruling 2026-08-20).
  //
  // This was a hardcoded 60 days. A host published a gathering 64 days out, it never appeared here,
  // and nothing anywhere explained why. `eventsListingHorizonDays()` is the setting that replaced
  // it (/admin/events > Listing horizon): 0 means NO CAP, and 0 is the default, the missing-row
  // reading, and the fail-safe on a settings read error. A positive number caps at that many days.
  //
  // NULL means "omit the upper bound entirely" on all three reads below. Deliberately not a
  // far-future sentinel date: an unbounded query is the honest expression of no cap, and a sentinel
  // is only a hardcoded 60 wearing a bigger number.
  //
  // ⚠️ REMOVING THE DATE CEILING DOES NOT REMOVE THE ROW BUDGET. Every read below still carries
  // .limit(SERIES_WIDE_READ) and the ADR-897 series fold that budget exists for. If the far-future
  // set ever grows past that budget, the rows dropped are the FURTHEST out (each query is ordered
  // by starts_at ascending), which is the right tail to lose — raise SERIES_WIDE_READ deliberately
  // rather than reaching for a date ceiling again.
  const listUntil =
    horizonDays > 0
      ? new Date(nowDate.getTime() + horizonDays * 24 * 60 * 60 * 1000).toISOString()
      : null
  // An event stays "upcoming" through the end of its start day. starts_at stores the
  // wall-clock as UTC PARTS, so the floor must be the start of TODAY in the community's
  // HOME zone expressed the same way — otherwise, once UTC rolls past midnight (~5pm PT),
  // a plain UTC start-of-day floor lands on "tomorrow" and silently drops tonight's
  // not-yet-started events from every listing.
  const listableFrom = `${dayInZone(nowDate, HOME_TZ)}T00:00:00.000Z`

  // The columns we read for the card + facets. category / attendance_mode /
  // capacity / price_cents / cover_image_path are newer than the generated DB
  // types — read them through an untyped client (repo convention for
  // not-yet-regenerated columns; see lib/events/geocode.ts).
  const EVENT_SELECT = `id, title, slug, location, starts_at, ends_at, is_cancelled,
       featured_at, scope_id, scope_type, category, energy_tag, capacity, attendance_mode, price_cents,
       cover_image_path, theme, recurrence_type, recurrence_until, recurrence_rule, parent_event_id, poster_path, geog,
       hide_address, city, region,
       host_id, host_space_id, join_mode,
       host:profiles!host_id ( id, display_name, handle ),
       host_space:spaces!host_space_id ( name, brand_name, status, brand_logo_url )`

  // PUBLIC browse. `visibility = 'public'` is the whole rule for whether an event may be listed
  // publicly (ADR-844). A circle-scoped event used to be excluded outright, which meant a host who
  // set their circle's event to "Anyone" still never appeared to anyone outside that circle: the
  // setting said public and the browse said otherwise. Members still reach their own circles'
  // events through the circle query above (which also carries 'circle_only'), and the union
  // de-dupes, so honoring the host's choice here adds reach without duplicating rows.
  let publicQuery = admin
    .from('events')
    .select(EVENT_SELECT)
    .eq('visibility', 'public')
    .eq('status', 'published')
    .eq('is_cancelled', false)
    .is('removed_at', null) // LIVE-3435: a removed event never lists (its page 404s)
    .gte('starts_at', listableFrom)
  // The ceiling is applied only when there IS one; uncapped omits the bound (see listUntil).
  if (listUntil) publicQuery = publicQuery.lte('starts_at', listUntil)
  // A GLOBAL cap on the community's whole upcoming public set, not a display count: rows past it are
  // dropped by the DATABASE before the fold can run, so it is raised rather than multiplied (ADR-897).
  const rawPublicP = publicQuery
    .order('starts_at', { ascending: true })
    .limit(SERIES_WIDE_READ)
    .then(({ data }) => (data ?? []) as unknown as EventRow[])
  // The Spaces set to list low (LIVE-3964), read beside the public set and awaited at the sort.
  const lowListedP = lowListedSpaceIds()

  // The public read above is issued BEFORE the viewer is awaited (PERF-008): it needs only the query
  // gate. On every /events render the (main) layout has already resolved this request-cached row, so
  // awaiting it here costs nothing, and the public read overlaps the profile + memberships read below.
  const viewer = await getCachedViewerProfile()

  let myProfileId: string | null = null
  let myCircleIds: string[] = []
  let myCircles: { id: string; name: string }[] = []

  let myGeocell: { lat: number; lng: number } | null = null
  let homeLabel: string | null = null

  if (viewer) {
    myProfileId = viewer.id
    const [{ data: profile }, { data: memberships }] = await Promise.all([
      // The fuzzed home cell and the member's own words for it are not on the shared viewer row.
      admin
        .from('profiles')
        .select('home_geocell_lat, home_geocell_lng, home_label, city')
        .eq('id', viewer.id)
        .maybeSingle(),
      // The member's active circles AND their names in ONE read, through the memberships ->
      // circles foreign key, instead of two round trips in series.
      admin
        .from('memberships')
        .select('circle_id, circle:circles!memberships_circle_id_fkey ( id, name )')
        .eq('profile_id', viewer.id)
        .eq('status', 'active'),
    ])

    if (profile) {
      // The member's own words for their home base (Settings > Location), else their city. Shown on
      // the Frequency body's location pill; never an address (the geocell is the fuzzed ~1km cell).
      homeLabel = (profile.home_label || profile.city || '').trim() || null
      if (profile.home_geocell_lat != null && profile.home_geocell_lng != null) {
        myGeocell = { lat: Number(profile.home_geocell_lat), lng: Number(profile.home_geocell_lng) }
      }
    }
    // `isCrew`/`isHost` were computed here and returned on EventsIndexData until 2026-08-10.
    // ADR-913 moved the paid wall off event CREATION and onto the price field
    // (lib/events/ticket-eligibility.ts), which left isCrew feeding one @deprecated prop that
    // renamed it to `_isCrew` and never read it. `isHost` was never even destructured by a caller.
    const rows = (memberships ?? []) as unknown as { circle_id: string; circle: { id: string; name: string } | null }[]
    myCircleIds = rows.map((m) => m.circle_id)
    myCircles = rows.flatMap((m) => (m.circle ? [{ id: m.circle.id, name: m.circle.name }] : []))
  }

  // ── The three event sources + proximity, fetched in ONE wave ────────────────
  // (1) in-scope CIRCLE events, (2) every upcoming standalone PUBLIC event (hybrid scope,
  // ADR-254 — proximity never gates whether a public gathering appears; its own point
  // only enriches distance for the facet/sort, it never filters), and (3) the viewer's OWN
  // hosted events (root-cause fix for "only one event shows" — a host's circle_only / unclaimed
  // / space-adjacent gathering must still land in their library, deduped below). These reads are
  // mutually independent (each depends only on values resolved above), so they run concurrently
  // instead of in series; their cross-dependencies (circleIdSet filter, distance map, de-dup) are
  // applied AFTER, on the resolved results.
  const circleEventsP: PromiseLike<EventRow[]> = myCircleIds.length > 0
    ? (() => {
        let circleQuery = admin
          .from('events')
          .select(EVENT_SELECT)
          .in('scope_id', myCircleIds)
          // Browse shows only listable events: unlisted is link-only, private is
          // host-only (RLS enforces access; THIS enforces non-listing — ADR-202).
          .in('visibility', ['public', 'circle_only'])
          // Only published events list — never an unpublished poster-scan draft. The admin
          // client bypasses RLS, so this status gate (which the migration assumes) is on us.
          .eq('status', 'published')
          .eq('is_cancelled', false)
          .is('removed_at', null) // LIVE-3435: a removed event never lists (its page 404s)
          .gte('starts_at', listableFrom)
        // The ceiling is applied only when there IS one; uncapped omits the bound (see listUntil).
        if (listUntil) circleQuery = circleQuery.lte('starts_at', listUntil)
        // Over-fetch for the series fold (ADR-897): a post-query fold spends the LIMIT on rows it
        // then discards, so a single daily series could otherwise consume this whole budget.
        return circleQuery
          .order('starts_at', { ascending: true })
          .limit(SERIES_WIDE_READ)
          .then(({ data }) => (data ?? []) as unknown as EventRow[])
      })()
    : Promise.resolve([])

  const hostedEventsP: PromiseLike<EventRow[]> = myProfileId
    ? (() => {
        let hostedQuery = admin
          .from('events')
          .select(EVENT_SELECT)
          // Events the viewer HOSTS *or* POSTED on an organizer's behalf (posted_by_profile_id) —
          // an unclaimed posted event has host_id NULL, so a host-only filter dropped every event
          // the viewer created until someone claimed it. Both belong in their listing.
          .or(`host_id.eq.${myProfileId},posted_by_profile_id.eq.${myProfileId}`)
          .eq('status', 'published')
          .eq('is_cancelled', false)
          .is('removed_at', null) // LIVE-3435: a removed event never lists (its page 404s)
          // Community-scoped only: a viewer's SPACE events (scope_type 'standalone') must NOT leak
          // into the community events index — those live on the space, not here (ADR-254).
          .in('scope_type', ['circle', 'public'])
          .gte('starts_at', listableFrom)
        // The ceiling is applied only when there IS one; uncapped omits the bound (see listUntil).
        if (listUntil) hostedQuery = hostedQuery.lte('starts_at', listUntil)
        return hostedQuery
          .order('starts_at', { ascending: true })
          .limit(SERIES_WIDE_READ)
          .then(({ data }) => (data ?? []) as unknown as EventRow[])
      })()
    : Promise.resolve([])

  // Has the viewer ADDED any event? A single head-count over events they HOST *or* POSTED, at ANY
  // status/time (so a past event, a far-future one, or an unpublished poster draft all count) EXCEPT
  // ones they have removed (a deleted event is not manageable, so it must not keep the Manage + My
  // drafts actions on their /events home lit up). Runs in this same wave so it adds no serial
  // round-trip; fail-safe (a null count reads as "none" → the actions stay hidden).
  const userEventCountP: PromiseLike<number | null> = myProfileId
    ? admin
        .from('events')
        .select('id', { count: 'exact', head: true })
        .is('removed_at', null)
        .or(`host_id.eq.${myProfileId},posted_by_profile_id.eq.${myProfileId}`)
        .then(({ count }) => count ?? null, () => null)
    : Promise.resolve(0)

  const [circleEvents, rawPublic, hostedEvents, userEventCount] = await Promise.all([
    circleEventsP,
    rawPublicP,
    hostedEventsP,
    userEventCountP,
  ])
  const userHasEvents = computeUserHasEvents(userEventCount)

  // Distance enriches but never filters; the circleIdSet keeps a circle event from
  // reappearing as a standalone public row.
  // The host's listing choice applies HERE and only here: public browse (ADR-844). A host who
  // opted out keeps a fully public, linkable event, and still sees it in their own hosted rows
  // below and on their circle's own list, it simply is not merchandised alongside everyone else's.
  const circleIdSet = new Set(circleEvents.map((e) => e.id))
  const publicEvents: EventRow[] = listableOnly(rawPublic)
    .filter((e) => !circleIdSet.has(e.id))
    .map((e) => ({ ...e, is_public_standalone: true }))

  // De-dupe the union by id (an event can satisfy more than one source — e.g. a public event the
  // viewer also hosts). First writer wins, so circle/public provenance + distance survive.
  const events: EventRow[] = []
  const seenEventIds = new Set<string>()
  for (const e of [...circleEvents, ...publicEvents, ...hostedEvents]) {
    if (seenEventIds.has(e.id)) continue
    seenEventIds.add(e.id)
    events.push(e)
  }
  // 🔴 SCAN-1005: the address a host withheld (ADR-825) never leaves this loader. /events is anonymous-readable
  // and the rail map reads the same data on every member page, so the rule is applied once, here, for every
  // card, search hit and pin: the flag OR the host's own words (ADR-1028) coarsen the pin, and the flag swaps
  // the location line for the city line, the rule publicVisibleLocation states.
  for (const e of events) {
    e.address_hidden = e.hide_address === true || withholdsAddress(e.location)
    if (e.hide_address === true) e.location = cityLine(e)
    if (e.is_public_standalone) e.distance_m = eventDistanceM(e, myGeocell)
  }
  const hasAnyScope = myCircleIds.length > 0 || !!myGeocell || hostedEvents.length > 0

  // Everything below reads only the assembled `events` list (and myProfileId), so the five
  // remaining reads — circle names+coords, poster signed-URLs, going-counts, the viewer's own
  // RSVPs, and the ticket tiers — are mutually independent and run in ONE wave instead of serially.
  //
  // ⚠️ EVERY `.in(…)` READ BELOW SHARES ONE HAZARD: PostgREST caps a response at `max_rows`
  // (1,000 — supabase/config.toml) SERVER-SIDE, and neither service_role nor a `.limit()` raises
  // it. `eventIds` can reach 3 × SERIES_WIDE_READ = 1,500 (three sources, deduped), so a read
  // returning MORE THAN ONE ROW PER EVENT is the one that truncates first, silently. Measured
  // against that ceiling:
  //   · going-counts — WAS the exposed one (unbounded rows per event). Now grouped in the DB and
  //     chunked/paged in lib/events/going-counts.ts, so it cannot truncate on either path.
  //   · `myRsvpRows` — SAFE by constraint: `event_rsvps_event_profile_uniq` (20270303000000) makes
  //     it at most one row per event for one profile, so it can only reach 1,000 if this viewer is
  //     'going' to 1,000+ of the listed events. Not reachable in practice, and it fails toward
  //     "your RSVP badge is missing", not toward a wrong count.
  //   · `tierRows` — 🔴 STILL EXPOSED, and not fixed here (out of SCAN-303's scope): a listing can
  //     hold several ACTIVE tiers per event, so rows scale as events × tiers with no bound. Past
  //     1,000 the trailing events silently lose their "From $X" price stat. Needs the same
  //     treatment (group in SQL, or page) — tracked separately.
  //   · `circlesRows` — bounded by DISTINCT hosting circles, so it needs 1,000+ circles hosting
  //     listed events to truncate. Theoretical.
  const circleScopeIds = [...new Set(events.filter((e) => e.scope_type === 'circle').map((e) => e.scope_id))]
  const eventIds = events.map((e) => e.id)
  // Header-image priority mirrors the detail page: uploaded cover (public event-media URL) leads,
  // then the scanned poster (poster_path, a short-lived signed URL from the private bucket, batched
  // in one storage call) so a poster-captured event still shows its flyer instead of a placeholder.
  const posterPaths = events
    .filter((e) => !e.cover_image_path && e.poster_path)
    .map((e) => e.poster_path as string)

  const [circlesRows, posterUrlByPath, rsvpCounts, myRsvpRows, tierSummaries, payoutReady] = await Promise.all([
    circleScopeIds.length > 0
      ? admin.from('circles').select('id, name, latitude, longitude').in('id', circleScopeIds)
          .then(({ data }) => (data ?? []) as { id: string; name: string; latitude: number | null; longitude: number | null }[])
      : Promise.resolve([] as { id: string; name: string; latitude: number | null; longitude: number | null }[]),
    posterPaths.length > 0 ? posterSignedUrlMap(posterPaths) : Promise.resolve(new Map<string, string>()),
    // Going-counts, GROUPED IN THE DATABASE (lib/events/going-counts.ts). This used to read every
    // 'going' row for the whole listing and tally them in JS — a read that scaled with total
    // attendance across the catalog to produce one integer per event, and that silently TRUNCATED
    // at PostgREST's server-side `max_rows` (1,000) past which the counts under-reported with no
    // error, flipping "Has open spots" on for a full event and mis-ordering Popularity. The helper
    // prefers the `event_going_counts` RPC and falls back to a PAGED tally when that function is
    // absent, so it is correct both before and after that migration is applied. Fail-safe to {}.
    goingCountsByEvent(eventIds),
    eventIds.length > 0 && myProfileId
      ? admin.from('event_rsvps').select('event_id').in('event_id', eventIds).eq('profile_id', myProfileId).eq('status', 'going')
          .then(({ data }) => (data ?? []) as { event_id: string }[])
      : Promise.resolve([] as { event_id: string }[]),
    // Per-event tier price summaries, AGGREGATED IN THE DATABASE (lib/events/tier-prices.ts). This
    // used to read every active tier for the whole listing to resolve one short string per card —
    // a read that scaled as events x tiers to produce a label, and that could silently TRUNCATE at
    // PostgREST's server-side `max_rows` (1,000), past which a ticketed event renders "Free".
    // Chunking the input would not have fixed it (tiers are many-per-event, so a chunk's RESPONSE
    // is still unbounded), so the helper prefers the `event_tier_price_summary` RPC — one row per
    // event — and falls back to a PAGED read folded locally when that function is absent. Correct
    // both before and after the migration is applied. Fail-safe to {}.
    tierSummariesByEvent(eventIds),
    // Can the person Stripe would pay actually receive this money? Two reads for the whole page
    // (lib/events/payout-readiness.ts) rather than one pair per card, through the batched map
    // LIVE-126 built for exactly this. Absent = not ready, which is the direction every other
    // reader of this question fails.
    eventPayoutReadyMap(events),
  ])

  // Circle names + coordinates for the circle-scoped events.
  const circleNames: Record<string, string> = {}
  const circleCoords: Record<string, { lat: number; lng: number }> = {}
  for (const c of circlesRows) {
    circleNames[c.id] = c.name
    if (c.latitude != null && c.longitude != null) {
      circleCoords[c.id] = { lat: Number(c.latitude), lng: Number(c.longitude) }
    }
  }

  // Card header images (getPublicUrl is synchronous; the signed poster URLs came from the wave).
  // Each cover carries the host's focal point beside it (events.theme.coverFocus) so the card
  // crops through the SAME point the detail hero does — a portrait flyer whose title sits at the
  // top no longer gets sliced through the middle by the 16:9 card window. Unset === centered.
  const coverUrls: Record<string, string> = {}
  const coverFocus: Record<string, string> = {}
  for (const e of events) {
    if (e.cover_image_path) {
      // The CARD-SIZE copy (PERF-047, lib/events/card-photo.ts): a card never needs the full upload, and
      // the first card's photo is this page's largest paint. CardPhotoFallback swaps in the original
      // for a photo uploaded since the last card run.
      const { data } = admin.storage.from('event-media').getPublicUrl(cardPhotoPath(e.cover_image_path))
      if (data?.publicUrl) coverUrls[e.id] = data.publicUrl
    } else if (e.poster_path) {
      const signed = posterUrlByPath.get(e.poster_path)
      if (signed) coverUrls[e.id] = signed
    }
    if (coverUrls[e.id]) coverFocus[e.id] = readEventCoverFocus(e.theme)
  }

  const myRsvps = new Set<string>(myRsvpRows.map((r) => r.event_id))

  // Resolve each card's price stat from its summary. An ABSENT summary means "no active tiers",
  // which falls back to the event's own flat price — not the same as a present summary whose floor
  // is null ("has tiers, all free"), which is "Free" regardless of what price_cents says.
  //
  // 🔴 AND A CARD MAY DECLINE TO NAME ONE (EVT-PRICE-HONESTY). In TICKETS mode the number on a card
  // is an offer to take money, and an offer we cannot honour is the worst thing this listing can
  // print: OWN-074 measured a live $55 event whose host has no Connect account, so the card
  // advertised a purchase that dead-ended at checkout with TICKETS_NOT_READY. `null` means "say
  // nothing about price", NOT "free" -- the two are opposite claims and the card renders no stat at
  // all for the first. An RSVP-mode price is untouched: that money is collected at the door and
  // nothing goes through checkout (LIVE-314), so it is information rather than a promise.
  const priceLabels: Record<string, string | null> = {}
  for (const e of events) {
    const label = priceLabelFromSummary(e.price_cents, tierSummaries[e.id])
    // The same three-part derivation the detail page and lib/spaces/content-data.ts do: priced, on
    // a platform where ticketing is live, and not an RSVP-mode event.
    const ticketsMode = TICKETING_ENABLED && label !== 'Free' && (e.join_mode ?? 'auto') !== 'rsvp'
    priceLabels[e.id] = buyerMaySeePrice({ ticketsMode, payoutsReady: payoutReady[e.id] }) ? label : null
  }

  // ── Facets (applied server-side; URL-driven so the view stays shareable) ────
  const goingCount = (e: EventRow) => rsvpCounts[e.id] ?? 0
  const hasSpots = (e: EventRow) => e.capacity == null || goingCount(e) < e.capacity

  // Distance: prefer the event's OWN measured distance (standalone public events,
  // from the RPC); fall back to viewer → hosting-circle for circle events. Active
  // only when a home location is set.
  const { near, sort } = eventLocationFilter(params, !!myGeocell)
  const nearKm = near ? Number(near) : null
  const eventDistanceKm = (e: EventRow): number | null => {
    if (typeof e.distance_m === 'number') return e.distance_m / 1000
    if (myGeocell) {
      const c = circleCoords[e.scope_id]
      if (c) return distanceKm(myGeocell.lat, myGeocell.lng, c.lat, c.lng)
    }
    return null
  }
  // Free-text search over the fields we have client-side (title / location /
  // host). The richer FTS/embedding path (EVENTS-REWORK B2) lives server-side;
  // here we keep the listing honest with a simple contains match.
  const needle = query.toLowerCase()
  const matchesQuery = (e: EventRow) => {
    if (!needle) return true
    return (
      e.title.toLowerCase().includes(needle) ||
      (e.location ?? '').toLowerCase().includes(needle) ||
      (e.host?.display_name ?? '').toLowerCase().includes(needle)
    )
  }

  const isFree = (e: EventRow) => e.price_cents == null || e.price_cents === 0

  // ONE predicate per facet, so the list and every count next to a facet option ask the same
  // question. `passes(e, over)` evaluates the active URL facets with ONE of them replaced: that is
  // how "Body 12" is measured (the other facets as they stand, category = body).
  const windows = new Map<string, { from: Date; to: Date } | null>()
  const active: Record<FacetKey, string | undefined> = { category, format, date, price, energy, spots, near }
  const facetTest: Record<FacetKey, (e: EventRow, v: string) => boolean> = {
    category: (e, v) => e.category === v,
    format: (e, v) => (e.attendance_mode ?? 'in_person') === v,
    energy: (e, v) => e.energy_tag === v,
    price: (e, v) => (v === 'free' ? isFree(e) : v === 'paid' ? !isFree(e) : true),
    spots: (e, v) => (v === '1' ? hasSpots(e) : true),
    near: (e, v) => {
      const km = Number(v)
      if (!myGeocell || !km) return true
      const d = eventDistanceKm(e)
      return d != null && d <= km // no honest distance → can't claim it's near
    },
    date: (e, v) => {
      if (!windows.has(v)) windows.set(v, dateRangeWindow(v, nowDate))
      const w = windows.get(v)
      if (!w) return true
      const t = new Date(e.starts_at).getTime()
      return t >= w.from.getTime() && t <= w.to.getTime()
    },
  }
  const passes = (e: EventRow, over?: { key: FacetKey; value: string | null }): boolean => {
    for (const key of FACET_KEYS) {
      const v = over && over.key === key ? over.value : active[key]
      if (v && !facetTest[key](e, v)) return false
    }
    return matchesQuery(e)
  }

  const filteredEvents = events.filter((e) => passes(e))
  const filtering = !!(query || category || format || date || price || energy || spots || nearKm)

  // ── Sort ────────────────────────────────────────────────────────────────────
  // Default soonest-first. Distance + Relevance are only offered when meaningful
  // (a home location / an active search), so an absent/invalid value falls back
  // to date. Sorted in place on the filtered list (a copy — never mutate state).
  const effectiveSort =
    sort === 'distance' && myGeocell
      ? 'distance'
      : sort === 'popularity'
        ? 'popularity'
        : sort === 'relevance' && query
          ? 'relevance'
          : 'date'

  // ONE comparator for the whole list. It orders the cards AND, under a stated sort, elects which
  // date of a series stands for it (SERIES-RANK, ADR-1680), so the two can never disagree.
  const lowSpaces = await lowListedP
  const listedLow = (e: EventRow) => (e.host_space_id && lowSpaces.has(e.host_space_id) ? 1 : 0)
  const compareEvents = (a: EventRow, b: EventRow): number => {
    if (effectiveSort === 'distance') {
      const da = eventDistanceKm(a)
      const db = eventDistanceKm(b)
      if (da == null && db == null) return a.starts_at.localeCompare(b.starts_at)
      if (da == null) return 1
      if (db == null) return -1
      return da - db
    }
    if (effectiveSort === 'popularity') {
      const diff = goingCount(b) - goingCount(a)
      return diff !== 0 ? diff : a.starts_at.localeCompare(b.starts_at)
    }
    if (effectiveSort === 'relevance') {
      // Title hits rank above location/host hits; ties fall back to soonest.
      const score = (e: EventRow) => (e.title.toLowerCase().includes(needle) ? 0 : 1)
      const diff = score(a) - score(b)
      return diff !== 0 ? diff : a.starts_at.localeCompare(b.starts_at)
    }
    // The DEFAULT order (soonest first), with operator-FEATURED gatherings leading it (LIVE-264).
    // `events.featured_at` has existed since migration 20260616181100 with a write path in
    // /admin/events and a `FeaturedBadge` on the card, and until now no sort branch read it: an
    // operator could feature a gathering and nothing moved. Confined to the default branch on
    // purpose. Distance, popularity and relevance are the member stating how they want the list
    // ordered, and a curated pick must not quietly outrank a stated intent.
    const featured = (e: EventRow) => (e.featured_at ? 0 : 1)
    const byFeatured = featured(a) - featured(b)
    if (byFeatured !== 0) return byFeatured
    // A Space set to list low (owner 2026-12-15, LIVE-3964) follows everyone else in the default order.
    const byLow = listedLow(a) - listedLow(b)
    if (byLow !== 0) return byLow
    // Inside the featured band, the most recent pick leads; outside it, soonest first as always.
    if (a.featured_at && b.featured_at && a.featured_at !== b.featured_at) {
      return b.featured_at.localeCompare(a.featured_at)
    }
    return a.starts_at.localeCompare(b.starts_at)
  }

  // Collapse repeating series (ADR-897). AFTER the facet filter and BEFORE the sort, deliberately:
  // filtering first is what makes "the earliest eligible row" mean "the earliest occurrence INSIDE
  // the active date facet", so `?date=weekend` elects the Saturday date rather than the series' next
  // date generally. Folding before the sort keeps the sort below working on one row per
  // representative. `listableFrom` is passed straight through as the floor so the query and the fold
  // literally share one value and can never disagree about what counts as upcoming.
  //
  // Before this, one materialised daily series occupied up to 61 consecutive cards on /events and a
  // weekly one ~9 (the production read: "Meld - Community Cowork" and "Breathe Connect Expand"
  // filling the index).
  //
  // WHICH DATE STANDS FOR A SERIES (SERIES-RANK, ADR-1680). Soonest-first elects the next date, as it
  // always did. Under a sort the member chose (Nearest, Most going, Best match) the same comparator
  // elects instead, so a weekly class whose Thursday date has 40 going ranks on that 40, not on
  // Tuesday's 3. Ties fall back to the earliest date inside the fold, so nothing moves where the
  // dates rank alike.
  const folded = collapseSeries(filteredEvents, {
    perSeries: cardsPerSeries,
    upcomingFrom: listableFrom,
    elect: effectiveSort === 'date' ? 'earliest' : compareEvents,
  })

  const sortedEvents = [...folded.rows].sort(compareEvents)

  const goingEvents = sortedEvents.filter((e) => myRsvps.has(e.id))

  // ── Map pins (Events B-4) ───────────────────────────────────────────────────
  // Plot every in-person event we can place. A standalone PUBLIC event has no hosting
  // circle, so it plots at its OWN geocoded point (events.geog, now selected) — that's
  // the venue the host set, and the city-level privacy default that protects circle
  // homes doesn't apply to a public gathering. A CIRCLE event plots at its hosting
  // circle's PUBLIC city-level coordinates (ADR-186 privacy). Either way, online events
  // are skipped, and the toggle hides itself when there's nothing to map.
  //
  // ONE PIN PER SERIES (SERIES-PIN, ADR-1680). The card list carries up to `cardsPerSeries` dates of
  // one series, all at one venue, so plotting it row by row stacked identical pins on one spot. The
  // pin is the series' first card, and its popup says how many other dates there are, counted by
  // the same fold that built the list.
  const mapPins: EventMapPin[] = onePerSeries(sortedEvents, folded)
    .filter(({ row: e }) => e.attendance_mode !== 'online' && e.category !== 'online')
    .map(({ row: e, moreDates }): EventMapPin | null => {
      const base = {
        id: e.id,
        slug: e.slug,
        title: e.title,
        whenLabel: formatWhen(e.starts_at, nowDate),
        moreDates,
      }
      // Circle event → the circle's public coordinates (privacy-safe city pin).
      if (e.scope_type === 'circle' && circleCoords[e.scope_id]) {
        const c = circleCoords[e.scope_id]
        return { ...base, cityLabel: circleNames[e.scope_id] ?? null, lat: c.lat, lng: c.lng }
      }
      // Standalone / public event → its own geocoded point, when it has one. `geog` arrives
      // as an EWKB hex string from PostgREST, so decode it (never read `.coordinates` raw).
      const pt = pointFromGeog(e.geog)
      if (!pt) return null
      // SCAN-1005: a withheld address gets a grid cell, never the coordinate, and the city line, never the
      // venue. approximatePoint's null means NO PIN, never a fall back to the exact point.
      if (e.address_hidden) {
        const cell = approximatePoint(pt.lat, pt.lng, e.id)
        return cell ? { ...base, cityLabel: cityLine(e), lat: cell.lat, lng: cell.lng } : null
      }
      return { ...base, cityLabel: e.location ?? null, lat: pt.lat, lng: pt.lng }
    })
    .filter((p): p is EventMapPin => p !== null)

  // The "For You" lane is the page's one slow path (embedding scoring + optional
  // AI blurbs) — it streams in behind <Suspense> below so the shell, stats, and
  // event lists render immediately (PAGE-FRAMEWORK §5). Render it only when it
  // could have content: signed-in, no facet active, more than one event.
  const showForYou = !!myProfileId && !filtering && sortedEvents.length > 1

  // Facets + sort for the toolbar. Distance + the Distance sort only appear with a
  // home location; Relevance sort only with an active search.
  const facets: CatalogFacet[] = [
    { label: 'Category', paramKey: 'category', options: CATEGORY_OPTIONS },
    { label: 'Format', paramKey: 'format', options: FORMAT_OPTIONS },
    { label: 'Date', paramKey: 'date', options: DATE_OPTIONS },
    { label: 'Price', paramKey: 'price', options: PRICE_OPTIONS },
    { label: PACE_LABEL, paramKey: 'energy', options: ENERGY_OPTIONS },
    { label: 'Spots', paramKey: 'spots', options: SPOTS_OPTIONS },
    { label: 'Distance', paramKey: 'near', options: NEAR_OPTIONS, show: !!myGeocell },
  ]
  // THE COUNTS NEXT TO EVERY TAB AND FACET OPTION (Frequency body, templates/members/Events.html).
  // Each is the number of cards that option would draw: the same predicate, the same series fold
  // the list runs, so a count can never promise a card the list then withholds.
  const foldCount = (rows: EventRow[]) =>
    collapseSeries(rows, { perSeries: cardsPerSeries, upcomingFrom: listableFrom }).rows.length
  const facetCounts = countFacetOptions(
    events,
    facets.filter((f) => f.show !== false).map((f) => ({ key: f.paramKey as FacetKey, values: f.options.map((o) => o.value) })),
    passes,
    foldCount,
  )

  // The month grid needs every matching DATE, not the folded cards: a weekly class is on the
  // calendar every week. Soonest first, the same rows the fold started from.
  const calendarEvents = [...filteredEvents]
    .filter((e) => !e.is_cancelled)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))

  const sortOptions: SortOption[] = [
    SORT_DATE,
    ...(myGeocell ? [SORT_DISTANCE] : []),
    SORT_POPULARITY,
    ...(query ? [SORT_RELEVANCE] : []),
  ]

  return {
    content: {
      title: pageTitle,
      description: pageDescription,
      body: pageBody ?? null,
      heroImage: heroImage ?? null,
      ctaLabel: ctaLabel ?? null,
      ctaHref: ctaHref ?? null,
    },
    nowDate,
    myProfileId,
    myCircles,
    goingEvents,
    sortedEvents,
    mapPins,
    circleNames,
    coverUrls,
    coverFocus,
    rsvpCounts,
    priceLabels,
    myRsvps,
    filtering,
    hasAnyScope,
    userHasEvents,
    showForYou,
    facets,
    sortOptions,
    facetCounts,
    calendarEvents,
    homeLabel,
    hasHome: !!myGeocell,
  }
}
