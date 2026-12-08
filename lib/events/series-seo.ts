import 'server-only'
import { listReadFailClosed } from '@/lib/discover'
import { createAdminClient } from '@/lib/supabase/admin'
import { EVENT_MEDIA_BUCKET } from './hero-url'
import { eventHasEnded } from './end-time'
import { HOME_TZ, dayInZone } from '@/lib/time/zone'
import {
  DEFAULT_INDEXED_OCCURRENCES,
  SERIES_COLUMNS,
  collapseSeries,
  isSeriesCadence,
  seriesKey,
  seriesUpcomingFloor,
} from './series'

// The CRAWL side of the series fold (ADR-897). Browse stopped flooding when the read edges started
// calling collapseSeries; the sitemap, the robots directives and /llms.txt did not, so a weekly
// cowork series still advertised ~9 near-identical URLs and a daily one ~61, each with its own OG
// image entry. Google's own duplicate handling then picks a winner for us, and the one it picks is
// routinely a mid-series date rather than the series page a member should land on.
//
// THREE THINGS LIVE HERE AND NOWHERE ELSE:
//   1. THE CRAWL GATE, written once. When this module was built, `public_events`
//      (20260612020000_public_events_price.sql:33-36) filtered ONLY `is_cancelled = false AND
//      starts_at >= now()` — no visibility, no status, no removed_at — so the sitemap had been
//      advertising unlisted and draft events, and events a moderator removed, since that RPC
//      shipped. Rather than loosen a SECURITY DEFINER WHERE clause other callers depend on, this
//      module read `events` directly under the full gate. ADR-903 has since narrowed the RPC to the
//      same shape, so the two agree; this reader stays direct because it also needs the recurrence
//      columns the RPC does not project. The gate here is never wider than the RPC's.
//   2. THE ORDINAL. A row's position among the still-live dates of its series, 0 = the earliest one
//      (the series home). Robots directives are a pure function of that number.
//   3. THE ONE-OFF SHORT CIRCUIT. `events.recurrence_type` is `text NOT NULL DEFAULT 'none'`
//      (20240208000000_event_recurrence.sql:22), so a one-off's value is the TRUTHY string 'none'.
//      An earlier draft branched on `!row.recurrence_type`, which is never true, and would have run
//      two count queries in generateMetadata for every ordinary event on the hottest public page.
//      `seriesSeoFacts` answers a one-off with ZERO reads, from the row the caller already had.

/** Ceiling on the rows the sitemap reader pulls before folding. A post-query fold spends the LIMIT
 *  on rows it discards, and one daily series is ~61 of them, so the crawl read is deliberately wide.
 *  2000 rows is ~7 daily series' worth of headroom over the whole upcoming public set. */
export const SITEMAP_EVENT_ROW_CAP = 2000

/** Cap on the rows `countUpcomingPublicSeries` scans. Same reasoning; the count degrades to a floor
 *  (never an inflated number) if the community ever outgrows it. */
const SERIES_COUNT_ROW_CAP = 2000

export interface SitemapEventEntry {
  slug: string
  /** ISO instant of the date this URL represents. NOT the sitemap's `lastModified` any more
   *  (SCAN-661): a start date is in the future for every upcoming event, and a future lastmod is
   *  the one value Google documents as a reason to stop trusting the field for the whole file. */
  startsAt: string
  /** ISO instant of the row's last write (`events.updated_at`, SCAN-1184: a trigger-maintained
   *  column, backfilled from published_at or created_at). The sitemap's `lastModified` when it is
   *  not in the future; absent when the column is null, so absent still beats invented (LIVE-197). */
  updatedAt?: string
  /**
   * The event's PUBLIC cover image URL, for the image-sitemap extension — or absent when the row
   * has no uploaded cover.
   *
   * 🔴 THE HOST-UPLOADED COVER ONLY, AND DELIBERATELY NOT `resolveEventHeroUrl`. An event has three
   * artwork sources (lib/events/hero-url.ts) and two of them live in a PRIVATE bucket reachable
   * only through `createSignedUrl`. A signed URL EXPIRES, and an image sitemap full of URLs that
   * 404 in a week is LIVE-205's defect on a timer — an advertised image that is not there. So a
   * scanned-poster-only event correctly carries no image here rather than a URL with a fuse in it.
   *
   * Absent beats invented, the same rule LIVE-197 applied to `lastModified`.
   */
  image?: string
  /** The indexable series anchor, or the earliest elected date when there is no eligible anchor.
   *  FALSE for every one-off, so `isSeriesHome` is never a synonym for "an event". */
  isSeriesHome: boolean
  /** The event's title, for /llms.txt's dated list (SCAN-1564). The sitemap does not read it. */
  title?: string
  /** The event's own city (`events.city`, city-level only, never the venue), or absent. */
  city?: string
  /** The IANA zone the date is written in, or absent (the reader falls back to HOME_TZ). */
  timeZone?: string
}

export interface SeriesSeoFacts {
  /** The row belongs to a series at all: it carries a parent, or it is an anchor with a cadence. */
  inSeries: boolean
  /** The row is the series ANCHOR row (`parent_event_id IS NULL` and a real cadence). */
  isAnchor: boolean
  /** Position among the series' still-live dates; 0 = the earliest, i.e. the series home.
   *  `null` for a one-off. A row whose own date has passed counts 0 live dates before it, so a past
   *  anchor lands on 0 — which is the answer we want, see `suppressPastNoindex`. */
  ordinal: number | null
  /** At least one date of this series is still ahead. Only computed when the row itself is past,
   *  because that is the only question it is asked. */
  seriesLive: boolean
}

const ONE_OFF_FACTS: SeriesSeoFacts = { inSeries: false, isAnchor: false, ordinal: null, seriesLive: false }

/** The row `seriesSeoFacts` needs. `generateMetadata` already fetches the event, so it hands this in
 *  and the function costs it nothing extra for the common case. */
interface SeriesSeoRow {
  id: string
  starts_at: string | null
  recurrence_type?: string | null
  parent_event_id?: string | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The community wall-clock floor for "still upcoming". Never `new Date()`: at 5:01pm Pacific it is
 *  already tomorrow in UTC, which would drop tonight's gathering out of the sitemap and flip its
 *  page to noindex a few hours early. Same floor browse uses, so crawl and browse agree. */
function upcomingFloor(): string {
  return seriesUpcomingFloor(dayInZone(new Date(), HOME_TZ))
}

/**
 * MAY THIS DATE BE INDEXED? PURE, and the single answer both crawl surfaces are built on: the
 * sitemap decides how many URLs to emit per series with the same number this decides with, so a
 * URL we advertise is never a URL whose page says noindex. That contradiction is the one a crawler
 * resolves in its own favour, not ours.
 *
 * Reads as a whitelist rather than a blacklist on purpose — every `true` below is a stated reason
 * to index, so a future branch that forgets to answer falls through to `false` (quiet) rather than
 * to "index everything".
 *
 *   • a one-off, or a row we could not place (`ordinal: null`, i.e. a read failed) — not our call,
 *     indexed as it is today
 *   • the series ANCHOR at any ordinal — never suppressed by this rule; the series page falling out
 *     of the index while its third date stayed in is the exact inversion ADR-897 exists to fix
 *   • the elected series home (ordinal 0) and the next `indexedOccurrences` dates
 *
 * `indexedOccurrences` counts dates AFTER the home, so 2 means three indexable URLs. 0 is legal
 * and means "the series page only"; a negative or malformed number clamps to 0, never to "all".
 */
export function isOccurrenceIndexed(
  facts: SeriesSeoFacts,
  indexedOccurrences: number = DEFAULT_INDEXED_OCCURRENCES,
): boolean {
  if (!facts.inSeries || facts.ordinal == null) return true
  if (facts.isAnchor) return true
  return facts.ordinal <= allowedOccurrences(indexedOccurrences)
}

/** The allowance, coerced once. A NaN/Infinity means the caller's settings read failed, so fall
 *  back to the shipped recommendation; a negative means someone typed one, so clamp to the floor. */
function allowedOccurrences(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : DEFAULT_INDEXED_OCCURRENCES
}

/**
 * Robots for one occurrence. PURE.
 *
 * Beyond `indexedOccurrences`, a date goes `noindex, follow`: the page stays live, RSVP-able and
 * SELF-canonical, and keeps passing its links (including the visible back-link to the series) up to
 * the series page.
 *
 * 🔴 It must NOT canonicalise to the series page. `rel=canonical` tells Google the URL is a duplicate
 * that should not rank, which would delete the "the next dates are indexed" half of this design and
 * would demote a date that grew its own roster. `noindex, follow` + self-canonical is the exact
 * pairing the page already uses for a past event.
 *
 * The series HOME is never noindexed by this rule, at any ordinal maths — that inversion (the series
 * page falling out of the index while its third date stayed in) is the bug this whole effort exists
 * to fix.
 */
export function seriesRobots(
  facts: SeriesSeoFacts,
  indexedOccurrences: number = DEFAULT_INDEXED_OCCURRENCES,
): { index: false; follow: true } | undefined {
  // `undefined`, not `{ index: true, follow: true }`: an ABSENT robots key inherits the (main)
  // layout's metadata, while a present one REPLACES it wholesale — Next merges nested metadata
  // fields by overwrite, not by merge (node_modules/next/dist/docs/01-app/03-api-reference/
  // 04-functions/generate-metadata.md:1328). Returning a "yes" object here would quietly drop
  // whatever robots fields the layout sets on every indexable event page.
  // Callers must OMIT the key via a conditional spread (`...(robots ? { robots } : {})`), never
  // write `robots: seriesRobots(...)` directly: Next iterates every own key of the metadata
  // object, so a key present with the value undefined still replaces the layout block with nothing.
  return isOccurrenceIndexed(facts, indexedOccurrences) ? undefined : { index: false, follow: true }
}

/**
 * Should the page's existing "this event has ended" noindex be CANCELLED? PURE.
 *
 * A long-running series' anchor row keeps its original, now-past `starts_at` forever, so the page
 * that IS the series reads as "ended" while the series meets every Tuesday. Suppressing the past
 * noindex for a live anchor is the D1 fix. A past CHILD is genuinely over and stays noindexed.
 */
export function suppressPastNoindex(facts: SeriesSeoFacts): boolean {
  return facts.isAnchor && facts.seriesLive
}

const NOINDEX_FOLLOW = { index: false, follow: true } as const

/**
 * Crawl plan for the public share page (SCAN-1014 / ADR-1751). PURE.
 *
 * An unlisted event is a link, not a listing (ADR-202). The page itself must stay live for anyone
 * holding that link (guest RSVP, OG preview), but it must not enter the index: generateMetadata
 * used to set a canonical and only noindex past and extra series dates, so a crawler that followed
 * a shared unlisted URL could keep it.
 *
 * Unlisted wins over the past and series rules. Those still apply to public pages. No canonical
 * on unlisted: a self-canonical would still name the URL as the document for this content. The
 * past-event pairing (noindex + self-canonical) stays for public dates that have ended.
 *
 * The share RPC also serves unlisted links. Require confirmed public visibility before indexing.
 */
export function publicEventIndexPlan(opts: {
  visibility: string | null
  ended: boolean
  facts: SeriesSeoFacts
  indexedOccurrences: number
}): {
  robots: { index: false; follow: true } | undefined
  canonical: boolean
} {
  if (opts.visibility !== 'public') {
    return { robots: NOINDEX_FOLLOW, canonical: false }
  }
  const pastRobots = opts.ended && !suppressPastNoindex(opts.facts) ? NOINDEX_FOLLOW : undefined
  return {
    robots: pastRobots ?? seriesRobots(opts.facts, opts.indexedOccurrences),
    canonical: true,
  }
}

/**
 * Facts about one event's place in its series, for `generateMetadata`.
 *
 * Costs ZERO queries for a one-off (the overwhelming majority of pages), one `count` for an upcoming
 * occurrence, and two for a past one. Never throws: any error degrades to "not in a series", which
 * leaves the page's existing metadata exactly as it is today.
 */
export async function seriesSeoFacts(row: SeriesSeoRow): Promise<SeriesSeoFacts> {
  const parentId = row.parent_event_id ?? null
  const isAnchor = parentId == null && isSeriesCadence(row.recurrence_type)
  // The short circuit. Branching on `!row.recurrence_type` here would never fire (see the header).
  if (!isAnchor && parentId == null) return ONE_OFF_FACTS

  const key = seriesKey({ id: row.id, starts_at: row.starts_at, parent_event_id: parentId })
  // The key is interpolated into a PostgREST `.or()` expression below, so this is the sanitizer too
  // (same rule as lib/events/series-dates.ts and lib/events/circle-upcoming.ts).
  if (!UUID.test(key) || typeof row.starts_at !== 'string') {
    return { inSeries: true, isAnchor, ordinal: null, seriesLive: false }
  }

  const floor = upcomingFloor()
  try {
    const admin = createAdminClient()
    const live = () =>
      admin
        .from('events')
        .select('id', { count: 'exact', head: true })
        .or(`id.eq.${key},parent_event_id.eq.${key}`)
        .eq('status', 'published')
        .eq('visibility', 'public')
        .eq('is_cancelled', false)
        .is('removed_at', null)
        .gte('starts_at', floor)

    const { count, error } = await live().lt('starts_at', row.starts_at)
    if (error) return { inSeries: true, isAnchor, ordinal: null, seriesLive: false }
    const ordinal = count ?? 0

    // Only a row whose own date has passed needs the second read: for anything still ahead, the row
    // itself proves the series is live. Compared as INSTANTS, never as strings — Postgres emits both
    // `...Z` and `...+00:00` for the same moment and a lexical compare gets that wrong.
    if (Date.parse(row.starts_at) >= Date.parse(floor)) {
      return { inSeries: true, isAnchor, ordinal, seriesLive: true }
    }
    const { count: liveCount } = await live()
    return { inSeries: true, isAnchor, ordinal, seriesLive: (liveCount ?? 0) > 0 }
  } catch {
    return { inSeries: true, isAnchor, ordinal: null, seriesLive: false }
  }
}

type ShareEventSeo = {
  facts: SeriesSeoFacts
  timeZone: string | null
  series?: { eventId: string; parentEventId: string | null; recurrenceType: string | null }
  /** `events.visibility`, or null when the row could not be read. */
  visibility: string | null
}

/**
 * Series facts plus visibility for the public share page. One admin read: the page's
 * `generateMetadata` already paid for the series columns, and SCAN-1014 needs `visibility` which
 * `public_event_by_slug` does not return. Widening that SECURITY DEFINER RPC (granted to anon)
 * is a DROP + CREATE; this read is the same service-role path `seriesSeoFactsBySlug` already used,
 * plus one column. A failed read returns unknown visibility so the page can withhold indexing.
 */
export async function shareEventSeo(slug: string): Promise<ShareEventSeo> {
  try {
    const admin = createAdminClient()
    const { data } = await admin
      .from('events')
      .select(`id, starts_at, visibility, time_zone, ${SERIES_COLUMNS}`)
      .eq('slug', slug)
      .maybeSingle()
    if (!data) return { facts: ONE_OFF_FACTS, visibility: null, timeZone: null }
    const row = data as SeriesSeoRow & { visibility: string | null; time_zone: string | null }
    const facts = await seriesSeoFacts(row)
    const series = facts.inSeries
      ? { eventId: row.id, parentEventId: row.parent_event_id ?? null, recurrenceType: row.recurrence_type ?? null }
      : undefined
    return { facts, visibility: row.visibility, timeZone: row.time_zone, series }
  } catch {
    return { facts: ONE_OFF_FACTS, visibility: null, timeZone: null }
  }
}

/** Series facts for a caller that does not already hold the recurrence columns. */
export async function seriesSeoFactsBySlug(slug: string): Promise<SeriesSeoFacts> {
  return (await shareEventSeo(slug)).facts
}

/**
 * Every event URL the sitemap should advertise: the indexable series anchor, the allowed
 * upcoming dates, and one entry per one-off. The same date ordinal is used by page metadata.
 *
 * `occurrences` counts dates after the first upcoming date. An earlier live series anchor
 * gets its own entry without displacing an indexable occurrence.
 */
export async function listSitemapEventEntries(opts: {
  failClosed?: boolean
  occurrences?: number
  limit?: number
}): Promise<SitemapEventEntry[]> {
  const occurrences = Number.isFinite(opts.occurrences)
    ? Math.max(0, Math.floor(opts.occurrences as number))
    : DEFAULT_INDEXED_OCCURRENCES
  const limit = Math.max(1, Math.min(Math.floor(opts.limit ?? SITEMAP_EVENT_ROW_CAP), SITEMAP_EVENT_ROW_CAP))

  try {
    const admin = createAdminClient()
    const floor = upcomingFloor()
    const publicRows = () => admin
      .from('events')
      .select(`id, slug, title, city, starts_at, ends_at, time_zone, is_cancelled, cover_image_path, updated_at, ${SERIES_COLUMNS}, space_id, crawl_space:spaces!space_id(status, visibility)`)
      .eq('status', 'published')
      .eq('visibility', 'public')
      .eq('is_cancelled', false)
      .is('removed_at', null)
    const upcomingQuery = () => publicRows()
      .gte('starts_at', floor)
      .order('starts_at', { ascending: true })
      .limit(limit)
    const { data, error } = opts.failClosed
      ? { data: await listReadFailClosed('sitemap.events', upcomingQuery), error: null }
      : await upcomingQuery()
    if (error || !Array.isArray(data) || data.length === 0) return []

    type Row = {
      id: string
      slug: string | null
      title?: string | null
      city?: string | null
      starts_at: string | null
      ends_at: string | null
      time_zone: string | null
      is_cancelled: boolean | null
      cover_image_path: string | null
      updated_at: string | null
      recurrence_type: string | null
      recurrence_until: string | null
      parent_event_id: string | null
      space_id: string | null
      crawl_space: { status: string; visibility: string } | null
    }
    const rows = data as Row[]

    // perSeries = 1 + occurrences: the home, then the next N dates. A one-off is its own group of
    // one and is unaffected by the number.
    const { groups } = collapseSeries(rows, {
      perSeries: 1 + occurrences,
      upcomingFrom: floor,
      maxDates: 1 + occurrences,
    })

    const now = Date.now()
    const publiclyReachable = (row: Row) => row.space_id == null
      || (row.crawl_space?.status === 'active' && row.crawl_space.visibility === 'network')
    const liveSeriesKeys = new Set(rows.filter(row => publiclyReachable(row) && !eventHasEnded(row, now)).map(seriesKey))
    const upcomingIds = new Set(rows.map(row => row.id))
    // Only fetch earlier anchors for series that still have a public date. The selected IDs have
    // already passed the upcoming reader's cap; batch them to keep PostgREST URLs bounded.
    const anchorIds = [...liveSeriesKeys].filter(id => UUID.test(id) && !upcomingIds.has(id))
    const olderAnchors = new Map<string, Row>()
    for (let offset = 0; offset < anchorIds.length; offset += 100) {
      const anchorsQuery = () => publicRows()
        .in('id', anchorIds.slice(offset, offset + 100))
        .is('parent_event_id', null)
        .lt('starts_at', floor)
      const anchors = opts.failClosed
        ? await listReadFailClosed('sitemap.events.anchors', anchorsQuery)
        : (await anchorsQuery()).data
      for (const row of (anchors ?? []) as Row[]) {
        if (publiclyReachable(row) && row.slug && isSeriesCadence(row.recurrence_type)) olderAnchors.set(row.id, row)
      }
    }

    const out: SitemapEventEntry[] = []
    for (const group of groups) {
      const olderAnchor = olderAnchors.get(group.key)
      const candidates = olderAnchor ? [olderAnchor, ...group.representatives] : group.representatives
      candidates.forEach((r, index) => {
        if (!publiclyReachable(r) || !r.slug || typeof r.starts_at !== 'string') return
        // Fold before dropping ended dates to keep the exact same ordinals as the event pages.
        const liveAnchor = r.id === group.key && isSeriesCadence(r.recurrence_type)
          && liveSeriesKeys.has(group.key)
        if (eventHasEnded(r, now) && !liveAnchor) return
        const cover = r.cover_image_path
          ? (admin.storage.from(EVENT_MEDIA_BUCKET).getPublicUrl(r.cover_image_path).data?.publicUrl ?? null)
          : null
        out.push({
          slug: r.slug,
          startsAt: r.starts_at,
          isSeriesHome: group.recurring && index === 0,
          ...(typeof r.updated_at === 'string' ? { updatedAt: r.updated_at } : {}),
          ...(cover ? { image: cover } : {}),
          ...(typeof r.title === 'string' && r.title.trim() ? { title: r.title.trim() } : {}),
          ...(typeof r.city === 'string' && r.city.trim() ? { city: r.city.trim() } : {}),
          ...(typeof r.time_zone === 'string' && r.time_zone ? { timeZone: r.time_zone } : {}),
        })
      })
    }
    return out
  } catch (err) {
    if (opts.failClosed) throw err
    return []
  }
}

/**
 * How many distinct upcoming public series/one-offs a visitor could show up to — the number
 * `/llms.txt` publishes. `null` on any error, so the caller drops the line rather than quoting a
 * wrong figure.
 *
 * The old head count counted ROWS, so one daily cowork series inflated "public gatherings you can
 * show up to" by ~60. Same public gate as the sitemap (narrowed, never widened).
 */
export async function countUpcomingPublicSeries(): Promise<number | null> {
  try {
    const admin = createAdminClient()
    const floor = upcomingFloor()
    const { data, error } = await admin
      .from('events')
      .select('id, starts_at, parent_event_id')
      .eq('status', 'published')
      .eq('visibility', 'public')
      .eq('is_cancelled', false)
      .is('removed_at', null)
      .gte('starts_at', floor)
      .order('starts_at', { ascending: true })
      .limit(SERIES_COUNT_ROW_CAP)
    if (error || !Array.isArray(data)) return null
    const rows = data as { id: string; starts_at: string | null; parent_event_id: string | null }[]
    const keys = new Set<string>()
    for (const r of rows) {
      if (!r.id) continue
      keys.add(seriesKey(r))
    }
    return keys.size
  } catch {
    return null
  }
}
