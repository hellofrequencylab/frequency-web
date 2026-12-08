// The HTML-side series fold (ADR-897) — the twin of the calendar feeds' planCalendarFeed collapse
// (lib/events/ics.ts, ADR-807), for every surface that BROWSES events rather than calendaring them.
//
// Recurrence is MATERIALISED (ADR-007): an occurrence is a real `events` row carrying
// parent_event_id, and the daily cron keeps a 60-day horizon warm. Inside that horizon a daily series
// is ~61 rows, a weekly ~9. The .ics feeds have collapsed those to one RRULE VEVENT since ADR-807, but
// no HTML surface ever did, so /events, /discover, search, the Circle "Upcoming events" block and both
// rail panels each rendered one card per date. In production that meant a single cowork series
// occupying a dozen consecutive cards on the community index, and the fixed 3-slot blocks showing one
// gathering three times.
//
// THIS MODULE IS PURE AND HAS ZERO IMPORTS, deliberately:
//   • zero imports keeps lib/time/zone.ts's tz-lookup dataset out of any client bundle that touches a
//     card, so the module is importable from a client component;
//   • the consequence is it cannot build its own "today in the community's zone" floor, so the CALLER
//     passes `upcomingFrom` in. That is not an oversight, it is the seam.
//
// TWO TRAPS IT EXISTS TO SURVIVE (both cost production bugs before the fold existed):
//   1. THE ANCHOR AGES OUT. Browse filters starts_at >= today, so a long-running series' ANCHOR row is
//      gone from the result set the moment its original date passes; only children remain. Electing
//      "the anchor" would therefore DELETE every established series from the index. The fold keys on
//      seriesKey = parent_event_id ?? id and elects the EARLIEST ROW PRESENT IN THE CALLER'S RESULT.
//   2. ROWS WIN OVER ARITHMETIC. lib/events/recurrence.ts nextOccurrence() computes a date from the
//      cadence; the materialised rows are the truth and can disagree (a cancelled or never-minted
//      occurrence). This module never expands a cadence and never calls nextOccurrence.

/** Cards shown per series on a browse surface. Operator-tunable; this is the zero-config default. */
export const DEFAULT_CARDS_PER_SERIES = 3
/**
 * Cards per series on a FIXED TEASER BLOCK — a rail panel, the Channel strip, a Circle's
 * "Upcoming events" card, a search result list. ONE, and it has to be one.
 *
 * DEFAULT_CARDS_PER_SERIES = 3 is sized for a DEEP list (the /events index shows ~40 cards, so three
 * dates of one series is texture, not a takeover). On a block with three slots it is a no-op: three
 * slots filled by three dates of the same series is EXACTLY the screenshot this work exists to fix.
 * The same reasoning covers a result list, which answers "which gathering", not "which date".
 *
 * Depth is not lost, it moved: the event page's date rail (lib/events/series-dates.ts) carries the
 * other dates, and every block keeps its "See all events" link.
 *
 * ⚠️ Consequence for the operator kill switch (cardsPerSeries = 60): it restores one-card-per-date on
 * the deep lists, NOT on these blocks. A block that shows sixty dates of one series shows nothing
 * else, which is the failure, not the escape from it.
 */
export const TEASER_CARDS_PER_SERIES = 1
/** Dates offered on an event page's series rail. Operator-tunable. */
export const DEFAULT_RAIL_DATES = 5
/** Hard cap on the `dates` array a group carries, so a daily series cannot hand a card 61 entries. */
export const DEFAULT_MAX_DATES = 12
/** Occurrences of a series that get their own indexed URL (the rest stay live but noindex).
 *
 *  8, not 2 (SCAN-1562). With 2, a weekly series let Google index only the next two weeks. Google crawled
 *  the later dates while they still said noindex (Search Console, 2026-12-08: 45 event dates "Excluded by
 *  noindex", crawled Nov 20 to 26) and did not come back when the window rolled onto them, so the dates
 *  people search for this week were the ones missing. 8 keeps about two months of a weekly series
 *  indexable, inside the 60-day materialisation horizon, and a daily series to a week and a bit. */
export const DEFAULT_INDEXED_OCCURRENCES = 8

/** The cadences that make a row a series anchor (ADR-007, widened by ADR-1299). ONE predicate for
 *  the whole repo. `recurrence_type` is `text NOT NULL DEFAULT 'none'`, so a one-off's value is the
 *  TRUTHY string 'none', never null — anything testing `!row.recurrence_type` is wrong.
 *
 *  ⚠️ THIS IS THE COARSE COLUMN, NOT THE RULE. Since ADR-1299 the cadence is a mirror of the FREQ
 *  of `events.recurrence_rule`, kept in step by the writers, and it is what every folding read,
 *  the occurrence cron's anchor filter, the partial index and the child-row DB CHECK still key on.
 *  It answers "is this a series, and roughly how often"; anything that needs to know WHICH dates
 *  reads the rule through lib/events/repeat-rule.ts. */
export const CADENCES: ReadonlySet<string> = new Set(['daily', 'weekly', 'monthly', 'yearly'])

export function isSeriesCadence(value: string | null | undefined): boolean {
  return typeof value === 'string' && CADENCES.has(value)
}

/** The three columns every folding read MUST add to its SELECT, verbatim. A read that omits them
 *  makes the fold a silent no-op — the single most likely way this ships half-working — so the
 *  wiring tests assert this exact string appears in each caller's select list. */
export const SERIES_COLUMNS = 'recurrence_type, recurrence_until, parent_event_id'

export interface SeriesFields {
  recurrence_type?: string | null
  recurrence_until?: string | null
  parent_event_id?: string | null
}

export interface SeriesRow extends SeriesFields {
  id: string
  starts_at: string | null
  slug?: string | null
  is_cancelled?: boolean | null
}

export function isSeriesAnchor(row: SeriesRow): boolean {
  return row.parent_event_id == null && isSeriesCadence(row.recurrence_type)
}

/** Does this row belong to a repeating event at all — as its anchor or as one of its dates? Pure,
 *  so a client component can ask it (the admin events list offers "Cancel series" on such rows,
 *  LIVE-206) without reaching the server-only loader that read the row. */
export function isSeriesMember(row: SeriesFields): boolean {
  return row.parent_event_id != null || isSeriesCadence(row.recurrence_type)
}

/** One date in a series, as a card or rail renders it. ONE declaration in the repo. */
export interface SeriesDate {
  id: string
  slug: string | null
  startsAt: string
}

export interface SeriesGroup<T> {
  /** parent_event_id ?? id — stable across the anchor ageing out. */
  key: string
  /** 1..perSeries rows, earliest first. */
  representatives: T[]
  /** Eligible dates, earliest first, capped at maxDates. */
  dates: SeriesDate[]
  /** TRUE eligible count, uncapped — what "and 8 more dates" counts. */
  dateCount: number
  /** dateCount minus the rows actually shown. */
  hiddenCount: number
  recurring: boolean
  /** Provably === key for a series; null for a one-off. */
  anchorId: string | null
  /** Whether the anchor row was in THIS result set. NOT a permission answer. */
  anchorPresent: boolean
}

/**
 * How a caller ranks rows, for the comparator form of `elect`: negative when `a` should stand for its
 * series ahead of `b`. It is the SAME comparator the caller sorts its list with, never a second one.
 */
export type SeriesRanking<T> = (a: T, b: T) => number

export interface CollapseOptions<T extends SeriesRow = SeriesRow> {
  perSeries?: number
  /** seriesUpcomingFloor(dayInZone(now, HOME_TZ)) — the caller owns the clock. */
  upcomingFrom?: string
  /** Default true; an undefined is_cancelled always passes. */
  dropCancelled?: boolean
  maxDates?: number
  /**
   * WHICH date represents a series. 'earliest' (the default) is "what's next", the right answer on
   * every upcoming browse surface. 'latest' is "what happened", and exists for exactly one caller:
   * the PAST half of search's partition, where electing the earliest row hands a query the series'
   * opening night from years ago. `dates` stays earliest-first either way.
   *
   * A COMPARATOR elects the best-ranked rows instead (SERIES-RANK, ADR-1680): /events sorted by
   * "Most going" is represented by the series' best-attended date and ranks on that date's numbers,
   * not on whichever date happens to be next. Pass the caller's own sort comparator, so the list is
   * ordered and elected by one rule. Ties fall back to the earliest date, so a comparator that cannot
   * tell two dates apart elects exactly what 'earliest' would.
   */
  elect?: 'earliest' | 'latest' | SeriesRanking<T>
}

export interface CollapseResult<T> {
  /** Input order, non-representatives removed. Every caller's sort survives byte for byte. */
  rows: T[]
  groups: SeriesGroup<T>[]
  /** Keyed by REPRESENTATIVE row id. Read on the server; pass primitives across the RSC boundary. */
  byRowId: Map<string, SeriesGroup<T>>
}

/** parent_event_id ?? id. The one key. */
export function seriesKey(row: SeriesRow): string {
  return row.parent_event_id ?? row.id
}

/** The wall-clock floor for "still upcoming", from a YYYY-MM-DD day already resolved in the
 *  community's home zone. `events.starts_at` stores the host's wall clock kept as UTC PARTS, so the
 *  floor must be expressed the same way. Never `new Date()`: at 5:01pm Pacific it is already tomorrow
 *  in UTC, and a naive compare drops tonight's 7pm gathering from every listing. */
export function seriesUpcomingFloor(todayInZone: string): string {
  return `${todayInZone}T00:00:00.000Z`
}

/** Parse to an instant. Postgres emits both `...Z` and `...+00:00` for the same moment, so every
 *  comparison goes through Date.parse rather than comparing strings. NaN for anything unparseable. */
function instant(value: string | null | undefined): number {
  return typeof value === 'string' ? Date.parse(value) : NaN
}

function clampPerSeries(value: number | undefined): number {
  // NOT PASSED is the only case that takes the default. An explicitly passed bad number (NaN from a
  // parsed setting, 0, a negative) clamps to the FLOOR of 1 instead, because a malformed operator
  // value must never silently delete every repeating event from browse, and must never silently
  // widen past what the operator asked for either.
  if (value === undefined) return DEFAULT_CARDS_PER_SERIES
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1
  return Math.max(1, Math.floor(value))
}

/**
 * Collapse a flat row list so a repeating series occupies `perSeries` cards instead of one per date.
 *
 * PURE. Returns `rows.filter(...)` in the caller's input order, so any sort already applied survives.
 * A row it cannot place — no id, no parseable `starts_at` — passes through untouched at its input
 * position and joins no group: silent deletion is the worse failure, and a SELECT that forgot `id`
 * must not collapse the whole list to one card (it did, in an early draft).
 */
export function collapseSeries<T extends SeriesRow>(
  rows: T[],
  opts: CollapseOptions<T> = {},
): CollapseResult<T> {
  const perSeries = clampPerSeries(opts.perSeries)
  const maxDates = typeof opts.maxDates === 'number' && opts.maxDates > 0 ? Math.floor(opts.maxDates) : DEFAULT_MAX_DATES
  const dropCancelled = opts.dropCancelled !== false
  const floor = instant(opts.upcomingFrom)

  // Bucket by series key, preserving first-appearance order for the groups list.
  const order: string[] = []
  const buckets = new Map<string, T[]>()
  const passthrough = new Set<number>()

  rows.forEach((row, i) => {
    // A falsy id or an undateable row cannot be grouped or counted. Pass it through.
    if (!row || !row.id || Number.isNaN(instant(row.starts_at))) {
      passthrough.add(i)
      return
    }
    const key = seriesKey(row)
    const bucket = buckets.get(key)
    if (bucket) bucket.push(row)
    else {
      buckets.set(key, [row])
      order.push(key)
    }
  })

  const groups: SeriesGroup<T>[] = []
  const byRowId = new Map<string, SeriesGroup<T>>()
  const keep = new Set<string>()

  for (const key of order) {
    const bucket = buckets.get(key)!

    // Eligible = not cancelled (when the caller opted in) and at or after the floor. Deduped by id:
    // a union read can legitimately deliver the same row twice, and it must count once.
    const seen = new Set<string>()
    const eligible: T[] = []
    for (const row of bucket) {
      if (seen.has(row.id)) continue
      seen.add(row.id)
      if (dropCancelled && row.is_cancelled === true) continue
      if (!Number.isNaN(floor) && instant(row.starts_at) < floor) continue
      eligible.push(row)
    }
    // Every occurrence cancelled or past: the group contributes nothing. The ONLY path on which a
    // series disappears, and only because the caller opted into dropCancelled.
    if (eligible.length === 0) continue

    // Earliest first, by INSTANT. Ties break on id so the order is total and stable.
    const byDate = [...eligible].sort((a, b) => {
      const d = instant(a.starts_at) - instant(b.starts_at)
      return d !== 0 ? d : a.id < b.id ? -1 : a.id > b.id ? 1 : 0
    })

    const anchorRow = bucket.find((r) => isSeriesAnchor(r)) ?? null
    // A row is part of a series if it carries a parent, or it is an anchor with a real cadence.
    const recurring = bucket.some((r) => r.parent_event_id != null || isSeriesAnchor(r))
    // Election order. Sorting `dates` is not enough on its own: a past-events reader needs the LAST
    // date to stand for the series, and reversing the input array would not do it — this fold
    // elects by INSTANT, not by input position.
    // A comparator re-ranks the earliest-first list with a STABLE sort, so a tie keeps date order.
    const elect = opts.elect
    const ranked =
      typeof elect === 'function'
        ? [...byDate].sort((a, b) => {
            const d = elect(a, b)
            return Number.isFinite(d) ? d : 0
          })
        : elect === 'latest'
          ? [...byDate].reverse()
          : byDate
    const representatives = ranked.slice(0, perSeries)

    const group: SeriesGroup<T> = {
      key,
      representatives,
      dates: byDate.slice(0, maxDates).map((r) => ({
        id: r.id,
        slug: r.slug ?? null,
        startsAt: r.starts_at as string,
      })),
      dateCount: byDate.length,
      hiddenCount: Math.max(0, byDate.length - representatives.length),
      recurring,
      anchorId: recurring ? key : null,
      anchorPresent: anchorRow != null,
    }
    groups.push(group)
    for (const r of representatives) {
      keep.add(r.id)
      byRowId.set(r.id, group)
    }
  }

  const out = rows.filter((row, i) => (passthrough.has(i) ? true : keep.has(row.id) && !isDuplicate(rows, i)))
  return { rows: out, groups, byRowId }
}

/** True when this exact row id already appeared earlier in the list — so a deduped representative is
 *  emitted once even if the caller's union delivered it twice. */
function isDuplicate<T extends SeriesRow>(rows: T[], index: number): boolean {
  const id = rows[index]?.id
  if (!id) return false
  for (let i = 0; i < index; i++) if (rows[i]?.id === id) return true
  return false
}

/** The rows-only wrapper every simple call site uses. */
export function collapseSeriesRows<T extends SeriesRow>(rows: T[], opts?: CollapseOptions<T>): T[] {
  return collapseSeries(rows, opts).rows
}

/**
 * HOW MANY GATHERINGS — the count twin of the fold (LIVE-198 / SERIES-COUNT).
 *
 * Every operator dashboard, Space card and stat tile that showed "N upcoming events" counted ROWS,
 * and recurrence is MATERIALISED (ADR-007), so a single weekly cowork inside the 60-day horizon
 * counted as nine events. Measured on production 2026-09-07: 21 upcoming non-cancelled rows are
 * 5 gatherings, and the two Spaces that run a weekly series each advertised 9 where 1 is true.
 *
 * IT IS DEFINED AS THE FOLD, NOT BESIDE IT. The body is `collapseSeriesRows(rows, perSeries: 1)`,
 * so the number is literally "how many cards a one-card-per-series render would draw" — a count and
 * the list under it can never drift, because there is one implementation and one series key
 * (`parent_event_id ?? id`). A second definition of "what a series is" is the drift this repo has
 * failed gates for; this one cannot acquire it.
 *
 * The caller therefore owns the clock exactly as it does for the fold: pass `upcomingFrom`
 * (upcomingEventFloor()) when the ROWS are not already floored by the query, and nothing when they
 * are. `dropCancelled` defaults to true, matching the fold.
 *
 * ⚠️ A row the fold cannot place — no id, or no parseable `starts_at` — passes through the fold and
 * so counts as one. That is deliberate: it is the number of cards that would render, and silently
 * dropping a row from a count is the same failure as silently dropping it from a list.
 */
export function countSeries<T extends SeriesRow>(rows: T[], opts: CollapseOptions<T> = {}): number {
  return collapseSeriesRows(rows, { ...opts, perSeries: 1 }).length
}

/**
 * countSeries, per bucket — for a batched read that fetched MANY owners' rows in one query and needs
 * one count each (the Spaces directory reads every listed Space's upcoming events at once).
 *
 * Bucketing happens FIRST and the fold runs per bucket, which is the only correct order: a series'
 * occurrences all belong to the same owner, so no series can straddle two buckets, and folding the
 * whole result set first would let one owner's rows decide another's count. A row whose key is
 * missing (a null `space_id`) belongs to no bucket and is skipped; a bucket with no eligible rows is
 * absent from the map rather than present as 0, so a caller can still tell "none" from "unknown".
 */
export function countSeriesBy<T extends SeriesRow>(
  rows: T[],
  keyOf: (row: T) => string | null | undefined,
  opts: CollapseOptions<T> = {},
): Map<string, number> {
  const buckets = new Map<string, T[]>()
  const order: string[] = []
  for (const row of rows) {
    if (!row) continue
    const key = keyOf(row)
    if (!key) continue
    const bucket = buckets.get(key)
    if (bucket) bucket.push(row)
    else {
      buckets.set(key, [row])
      order.push(key)
    }
  }
  const out = new Map<string, number>()
  for (const key of order) {
    const n = countSeries(buckets.get(key)!, opts)
    if (n > 0) out.set(key, n)
  }
  return out
}

/**
 * SEARCH's fold, for a reader that has run TWO reads around the wall-clock floor: `upcoming`
 * ascending from the floor, `past` DESCENDING below it. Each half folds SEPARATELY and the results
 * concatenate, so a still-running series is represented by its NEXT date and a finished one by its
 * LAST.
 *
 * WHY TWO READS AT ALL. Both search readers (app/(main)/search/page.tsx, app/api/search/route.ts)
 * had NO date floor and ordered ascending, so their window was the OLDEST N matching rows from the
 * beginning of time. Folding that single window would elect a series' very first date ever — a
 * worse bug than the duplication, and one that only shows on long-running series. The partition is
 * what lets search keep answering for past events while a live series still leads with its next date.
 *
 * The floor applies to the UPCOMING half only. Passing it to the past half would drop every past
 * row by construction, since "past" is defined as below that same floor.
 */
export function collapseSeriesAroundFloor<T extends SeriesRow>(
  upcoming: T[],
  past: T[],
  limit: number,
  opts: CollapseOptions<T> = {},
): T[] {
  const up = collapseSeriesRows(upcoming, opts)
  // The past half elects the LATEST date it holds. The default election ("what's next") would hand
  // a search for a five-year-old cowork series its opening night, because the fold elects by
  // instant and the oldest row in the window wins.
  const back = collapseSeriesRows(past, { ...opts, upcomingFrom: undefined, elect: 'latest' })
  // The halves are disjoint by starts_at but a SERIES straddles the floor, so a weekly cowork
  // appears in both — once as "next Tuesday" and once as "last Tuesday", in one result list.
  // Dedupe on the series key, keeping the UPCOMING representative: a live series must never be
  // shown by a date that already happened.
  const live = new Set(up.map((row) => seriesKey(row)))
  const merged = [...up, ...back.filter((row) => !live.has(seriesKey(row)))]
  const cap = typeof limit === 'number' && limit > 0 ? Math.floor(limit) : 1
  return merged.slice(0, cap)
}

/**
 * The next dates of ONE series, for an event page's rail. The caller has already fetched the sibling
 * rows through its own gates (this module never fetches). Earliest first, deduped, cancelled excluded,
 * capped at `limit`.
 */
export function seriesDates<T extends SeriesRow>(
  rows: T[],
  opts: { upcomingFrom?: string; limit?: number; dropCancelled?: boolean } = {},
): SeriesDate[] {
  const limit = typeof opts.limit === 'number' && opts.limit > 0 ? Math.floor(opts.limit) : DEFAULT_RAIL_DATES
  const dropCancelled = opts.dropCancelled !== false
  const floor = instant(opts.upcomingFrom)
  const seen = new Set<string>()
  const out: SeriesDate[] = []
  for (const row of rows) {
    if (!row || !row.id || seen.has(row.id)) continue
    const at = instant(row.starts_at)
    if (Number.isNaN(at)) continue
    if (dropCancelled && row.is_cancelled === true) continue
    if (!Number.isNaN(floor) && at < floor) continue
    seen.add(row.id)
    out.push({ id: row.id, slug: row.slug ?? null, startsAt: row.starts_at as string })
  }
  return out
    .sort((a, b) => {
      const d = instant(a.startsAt) - instant(b.startsAt)
      return d !== 0 ? d : a.id < b.id ? -1 : a.id > b.id ? 1 : 0
    })
    .slice(0, limit)
}

/**
 * ONE ENTRY PER SERIES, for a surface that plots places rather than listing cards (SERIES-PIN,
 * ADR-1680). The /events map is drawn from the sorted card list, which carries up to
 * `cardsPerSeries` dates of one series; every one of them sits on the same venue, so the map stacked
 * three identical pins on one spot and none of them said the gathering repeats.
 *
 * Walks `rows` (the caller's already-sorted, already-folded list) and keeps the FIRST row of each
 * series, so the pin is the card the member sees first. `moreDates` is the series' other eligible
 * dates, read from the fold that produced the list: `dateCount - 1`, because this row is one of
 * them. A row the fold did not group (a one-off, or a row it could not place) carries 0.
 */
export function onePerSeries<T extends SeriesRow>(
  rows: T[],
  folded: Pick<CollapseResult<T>, 'byRowId'>,
): Array<{ row: T; moreDates: number }> {
  const seen = new Set<string>()
  const out: Array<{ row: T; moreDates: number }> = []
  for (const row of rows) {
    if (!row || !row.id) continue
    const group = folded.byRowId.get(row.id)
    const key = group?.key ?? `row:${row.id}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ row, moreDates: group ? Math.max(0, group.dateCount - 1) : 0 })
  }
  return out
}

/** One series' dates as an operator picker lists them. `series` is false for a lone row. */
export interface SeriesPickerGroup<T> {
  key: string
  /** The title the group is headed by: the anchor's when it is present, else the first row's. */
  title: string
  /** True when two or more dates of one repeating event are present, so they belong under a heading. */
  series: boolean
  /** Earliest first. An operator reads a series' dates in calendar order whatever the list order. */
  rows: T[]
}

/**
 * GROUP, NEVER FOLD — the operator pickers' shape (SERIES-PICKER, ADR-1680).
 *
 * The QR check-in destination on /admin/qr and "Add an event" on a circle's Manage page each pick ONE
 * specific date: a check-in code belongs to a date, and attaching an event attaches that row. So the
 * browse fold (one card per series) is the wrong tool; it would hide the very date the operator
 * needs. What was wrong instead was that a daily series listed as up to 61 options with the same
 * bare title. This keeps every row and heads each series' dates with the series' title, in the order
 * each series first appears in `rows`, so the caller's ordering of whole gatherings survives.
 */
export function groupBySeries<T extends SeriesRow & { title?: string | null }>(rows: T[]): SeriesPickerGroup<T>[] {
  const order: string[] = []
  const buckets = new Map<string, T[]>()
  const seen = new Set<string>()
  for (const row of rows) {
    if (!row || !row.id || seen.has(row.id)) continue
    seen.add(row.id)
    const key = seriesKey(row)
    const bucket = buckets.get(key)
    if (bucket) bucket.push(row)
    else {
      buckets.set(key, [row])
      order.push(key)
    }
  }
  return order.map((key) => {
    const bucket = buckets.get(key)!
    const anchor = bucket.find((r) => r.id === key)
    const title = (anchor?.title ?? bucket[0].title ?? '').trim() || 'Untitled event'
    const byDate = [...bucket].sort((a, b) => {
      const d = instant(a.starts_at) - instant(b.starts_at)
      return Number.isNaN(d) ? 0 : d
    })
    // Two rows share a key only through parent_event_id, so a bucket of two or more IS a series.
    return { key, title, series: bucket.length > 1, rows: byDate }
  })
}

/** A post-query fold spends the query LIMIT on rows it then discards, so a folding read must
 *  over-fetch. Multiplier, not a guess: one daily series can occupy 61 rows of the budget. */
export const SERIES_FETCH_MULTIPLIER = 10
/** Ceiling on a DISPLAY-sized over-fetch, so a 3-slot block never reads the whole table. */
export const SERIES_FETCH_CEILING = 240

export function seriesFetchLimit(displayLimit: number): number {
  const want = typeof displayLimit === 'number' && displayLimit > 0 ? Math.floor(displayLimit) : 1
  return Math.min(SERIES_FETCH_CEILING, Math.max(want, want * SERIES_FETCH_MULTIPLIER))
}

/** For surfaces whose LIMIT is a GLOBAL cap on the community's whole upcoming set rather than a
 *  display count (the /events public union, the nearby distance read). SERIES_FETCH_CEILING does not
 *  apply there: rows dropped past this cap are dropped by the DATABASE, before the fold can run. */
export const SERIES_WIDE_READ = 500
