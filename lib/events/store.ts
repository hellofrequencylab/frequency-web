// Events tenancy data layer (Phase 0, ENTITY-SPACES-BUILD Epic 0.3 / ENTITY-SPACES-SYSTEM
// §4.3). Two seams the per-space profile work (Phase 1) needs:
//   - stampEventSpaceId(): the DEFAULT space_id for a new event — the root space (via
//     loadRootSpaceId), so new events created through the existing single-tenant flows are
//     space-stamped to root and nothing changes today. A space-scoped caller passes its own id.
//   - listEventsForSpace(): the by-space read that lists a Space's own events. It was written
//     for the Phase 1 profile's `entity-offerings` module, retired in LIVE-067; the live
//     consumers are entity-cta.tsx (the Book tab), lib/spaces/content-data.ts and
//     lib/spaces/profile-stats.ts.
//
// Server-only (admin client; callers enforce authz, exactly like the existing event flows).
// `space_id` (20260711000000_object_space_id.sql) and the rest of the columns here are covered
// by the regenerated DB types (ADR-246 closed), so everything reads through the typed client.

import { createAdminClient } from '@/lib/supabase/admin'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { readEventCoverFocus } from '@/lib/events/cover-focus'
import { DEFAULT_OBJECT_POSITION } from '@/lib/images/focal-point'
import { upcomingEventFloor } from './upcoming-floor'
import { SERIES_COLUMNS, SERIES_WIDE_READ, seriesUpcomingFloor } from './series'
import { seriesAnchorIsLive, type RepeatAnchorRow } from './calendar-repeats'
import { VISIBLE_LOCATION_COLUMNS, withVisibleLocation } from '@/lib/events/visible-location'

/** An event as the by-space read returns it (the columns the offerings/schedule modules need). */
export interface SpaceEvent {
  id: string
  slug: string
  title: string
  description: string | null
  starts_at: string
  ends_at: string | null
  host_id: string | null
  scope_id: string | null
  scope_type: string | null
  is_cancelled: boolean | null
  space_id: string | null
  time_zone: string | null
  /** 'draft' | 'published' — the manage calendar badges drafts; public readers filter on it. */
  status: string | null
  location: string | null
  plan_id?: string | null
  // The SERIES columns (ADR-897 / ADR-007). Present on every row this reader returns, so any caller
  // that COUNTS or LISTS these rows can fold occurrences into gatherings instead of counting dates.
  recurrence_type?: string | null
  recurrence_until?: string | null
  parent_event_id?: string | null
  /** The RRULE value (ADR-1299), so a site can expand an anchor across the year it shows (LIVE-905). */
  recurrence_rule?: string | null
  // ── Space-page Events block fields (view upgrade) — all in the generated DB types now (ADR-246
  // closed). All additive + nullable, so every existing caller
  // keeps its shape. capacity/price feed the card + popup; join_mode/hide_address carry the ADR-826 /
  // ADR-825 semantics; city/region/venue_name let a reader build the viewer-safe place line.
  capacity?: number | null
  price_cents?: number | null
  join_mode?: 'auto' | 'rsvp' | 'tickets' | null
  hide_address?: boolean | null
  city?: string | null
  region?: string | null
  venue_name?: string | null
  attendance_mode?: string | null
  /** The Space that HOSTS this event (ADR-819), which is a different question from `space_id`
   *  (where it sits on a calendar): its OWNER is the payee, so any reader answering "will this
   *  money land?" must key on this rather than on `host_id`. */
  host_space_id?: string | null
}

// 🔴 SERIES_COLUMNS is part of this SELECT, and it is load-bearing rather than decorative: three
// readers built on listEventsForSpace COUNT its rows (the Spaces manage rail's Calendar box, the
// Space calendar console's summary line, and the public profile hero stat), and recurrence is
// MATERIALISED (ADR-007), so without these columns the fold that turns occurrences back into
// gatherings is a silent no-op and each of them counts a weekly series nine times (LIVE-198).
// `recurrence_rule` rides beside them (LIVE-905): a Space website expands a live anchor across the whole
// year it draws, and without the rule a fortnightly series would expand weekly.
const COLS =
  `id, slug, title, description, starts_at, ends_at, host_id, host_space_id, scope_id, scope_type, is_cancelled, space_id, time_zone, status, location, plan_id, capacity, price_cents, join_mode, hide_address, city, region, venue_name, attendance_mode, recurrence_rule, ${SERIES_COLUMNS}`

/** An event row for the per-space CALENDAR (Events EC2): the fields the month grid + popup need. */
export interface SpaceCalendarEvent {
  id: string
  slug: string
  title: string
  starts_at: string
  ends_at: string | null
  location: string | null
  time_zone: string | null
  is_cancelled: boolean | null
  plan_id?: string | null
}

const CALENDAR_COLS = `id, slug, title, starts_at, ends_at, location, time_zone, is_cancelled, plan_id, ${VISIBLE_LOCATION_COLUMNS}`

/** A MASTER-calendar row: the display fields plus the three recurrence columns the feed RPCs have
 *  carried since 20261203000000. The .ics route already reads them to collapse a series to one
 *  RRULE; the HTML grid reads them to build its Repeats strip (LIVE-081). They are declared here so
 *  a caller cannot silently drop them again — the calendar page did exactly that for two months. */
type PublicCalendarEvent = SpaceCalendarEvent & {
  recurrence_type: string | null
  recurrence_until: string | null
  parent_event_id: string | null
}

/** A calendar event row with the gate columns (status/visibility/removed_at) alongside the
 *  display fields. */
export type SpaceCalendarEventRow = SpaceCalendarEvent & {
  status?: string | null
  visibility?: string | null
  removed_at?: string | null
}

/** The PER-SPACE on-page paint gate (LIVE-414): published + public/unlisted + not staff-removed +
 *  starting on/after `fromDay`. Cancelled is allowed so the grid can show it as footer
 *  text. The subscribed `.ics` still uses `passesCalendarGate`. Pure + unit-tested. */
export function passesCalendarPaintGate(e: SpaceCalendarEventRow, fromDayIso: string): boolean {
  return (
    (e.status ?? 'published') === 'published' &&
    (e.visibility === 'public' || e.visibility === 'unlisted') &&
    !e.removed_at &&
    startsOnOrAfter(e.starts_at, fromDayIso)
  )
}

/** The PER-SPACE calendar gate, applied on the event's OWN row in every branch (the leak contract):
 *  the paint gate AND non-cancelled. This is the exact set the space feed RPC
 *  (space_public_calendar_feed, recreated by 20270126000000) enforces in SQL; kept pure here so the
 *  store readers and the shared-event UNION apply the identical gate on each event's OWN row.
 *  Pure + unit-tested.
 *
 *  removed_at was ADDED 2026-07-29: removeEvent also sets is_cancelled today, so the
 *  hole was masked in practice — but that is one function's courtesy, not a contract, and this feed
 *  is handed to anonymous .ics subscribers. Same defence-in-depth call as ADR-899/903 made for the
 *  discover RPCs. */
export function passesCalendarGate(e: SpaceCalendarEventRow, fromDayIso: string): boolean {
  return !e.is_cancelled && passesCalendarPaintGate(e, fromDayIso)
}

/** Compare stored wall-clock UTC parts with a same-convention day bound. Parsing handles
 * `Z` versus `+00:00`; neither operand is an eventInstant or a real "now" timestamp. A
 * missing/invalid start (NaN) fails closed. Pure. */
function startsOnOrAfter(startsAt: string | null | undefined, fromDayIso: string): boolean {
  if (!startsAt) return false
  const t = new Date(startsAt).getTime()
  return !Number.isNaN(t) && t >= new Date(fromDayIso).getTime()
}

/** The MASTER-calendar gate: like passesCalendarGate but PUBLIC ONLY — 'unlisted' is EXCLUDED (the
 *  master feed is discovery, not link-reachable). Mirrors the `visibility = 'public'` clause of the
 *  public_calendar_feed() RPC, which is the runtime authority; this pure mirror documents + tests the
 *  exclusion so a regression is caught. Pure + unit-tested. */
export function masterCalendarIncludes(e: SpaceCalendarEventRow, fromDayIso: string): boolean {
  return (
    !e.is_cancelled &&
    (e.status ?? 'published') === 'published' &&
    e.visibility === 'public' &&
    startsOnOrAfter(e.starts_at, fromDayIso)
  )
}

/** UNION the space's OWN calendar rows with rows accepted-SHARED to it: re-apply the per-event gate on
 *  EACH row (the leak contract — a share is necessary, never sufficient), dedupe by id, sort by
 *  starts_at, cap at `limit`. Pure over the already-fetched rows, so the merge is unit-tested. */
export function mergeSpaceCalendarRows(
  ownRows: SpaceCalendarEventRow[],
  sharedRows: SpaceCalendarEventRow[],
  fromDayIso: string,
  limit: number,
  opts: { paintCancelled?: boolean } = {},
): SpaceCalendarEvent[] {
  const gate = opts.paintCancelled ? passesCalendarPaintGate : passesCalendarGate
  const byId = new Map<string, SpaceCalendarEvent>()
  for (const e of [...ownRows, ...sharedRows]) {
    if (!gate(e, fromDayIso)) continue
    if (!byId.has(e.id)) byId.set(e.id, e)
  }
  return [...byId.values()]
    .sort((a, b) => (a.starts_at < b.starts_at ? -1 : a.starts_at > b.starts_at ? 1 : 0))
    .slice(0, limit)
}

/** A shared-event row carries its HOME space id so the reader can re-gate the home space (below). */
export type SharedCalendarEventRow = SpaceCalendarEventRow & { space_id?: string | null }

/** Keep only accepted-shared rows whose HOME space may surface events on a co-host calendar: a
 *  network-visible + active space (`allowedHomeSpaceIds`), OR a platform event with no home space
 *  (`space_id` null). This is the co-host equivalent of the owned branch's `spaces` join — without it,
 *  a share out-lives its home space's walling (a suspended/hidden space's public event would keep
 *  showing on co-hosts). Mirrors the `space_public_calendar_feed` shared-branch home-space gate. Pure. */
export function filterSharedByHomeSpace(
  sharedRows: SharedCalendarEventRow[],
  allowedHomeSpaceIds: Set<string>,
): SharedCalendarEventRow[] {
  return sharedRows.filter((e) => e.space_id == null || allowedHomeSpaceIds.has(e.space_id))
}

/** The typed admin client — space_id / visibility / event_space_shares are all in the generated
 *  types (ADR-246 closed). */
type AdminClient = ReturnType<typeof createAdminClient>

/** Which of `spaceIds` are network-visible + active — the home spaces allowed to surface events on a
 *  co-host calendar (the shared branch's home-space gate). Platform events (null home) skip this and are
 *  allowed by `filterSharedByHomeSpace` directly. FAIL-SAFE: empty set on any error (drops every
 *  real-home shared event rather than risk surfacing a walled space's event). */
async function networkActiveHomeSpaceIds(admin: AdminClient, spaceIds: string[], strict = false): Promise<Set<string>> {
  const ids = [...new Set(spaceIds)]
  if (ids.length === 0) return new Set()
  try {
    const allowed = new Set<string>()
    // Bound each IN list below the response ceiling and avoid a huge filter URL.
    for (let offset = 0; offset < ids.length; offset += 200) {
      const { data, error } = await admin.from('spaces').select('id')
        .in('id', ids.slice(offset, offset + 200)).eq('visibility', 'network').eq('status', 'active')
      if (error) { if (strict) throw error; return new Set() }
      for (const row of (data ?? []) as Array<{ id: string }>) allowed.add(row.id)
    }
    return allowed
  } catch (error) {
    if (strict) throw error
    return new Set()
  }
}

/** Event ids ACCEPTED-shared TO this space (EC3). The share is NECESSARY here; the per-event
 *  visibility gate (passesCalendarGate) is re-applied by the caller on each event's OWN row, so a
 *  share never surfaces a private/draft/cancelled event. FAIL-SAFE: [] on any error. */
async function acceptedShareEventIds(admin: AdminClient, spaceId: string, exhaustive = false): Promise<string[]> {
  try {
    const ids: string[] = []
    for (let offset = 0; ; offset += 500) {
      let query = admin.from('event_space_shares').select('event_id').eq('space_id', spaceId).eq('status', 'accepted')
      if (exhaustive) query = query.order('event_id').range(offset, offset + 499)
      const { data, error } = await query
      if (error) { if (exhaustive) throw error; return [] }
      const page = (data ?? []) as Array<{ event_id: string }>
      ids.push(...page.map(row => row.event_id))
      if (!exhaustive || page.length < 500) break
    }
    return [...new Set(ids)]
  } catch (error) {
    if (exhaustive) throw error
    return []
  }
}

// Interpolated into PostgREST `.or()` filter strings below, so validate the shape even though both
// values come from our own DB reads (the same sanitizer-by-construction rule as
// lib/events/circle-upcoming.ts circleEventScopeFilter).
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// ── WHY THERE IS NO OWNER LOOKUP HERE (ADR-905) ───────────────────────────────────────────
// ADR-898 added two OWNER-IDENTITY membership axes to the Space calendar: events whose `host_id`
// is the Space's owner, and events that owner had personally accepted a cohost invite to. Both
// are deleted, and neither may come back.
//
// A PERSON IS NOT A SPACE. Owning a Space does not make everything you personally host that
// Space's programming, and the moment one person owns two Spaces the rule cross-contaminates
// every one of them. Measured on production before removal: those two axes placed 11 events on
// Space calendars that did not belong there (one owner's personally-hosted event appearing on all
// ten of their Spaces) and 0 that did. The explicit `host_space_id` axis contributed 0 rows
// beyond tenancy, because tenancy already covered every real case.
//
// Membership is now three DECLARATIONS, never an inference: the event is homed here (`space_id`),
// the event names this Space as its host (`host_space_id`), or it was accepted-shared here.
// The owner's report: "Space calendars should only show events, features and programs offered by
// that space."
//
// The co-hosting need ADR-898 was reaching for is real, but `event_cohosts` is keyed by PROFILE,
// so it cannot express "this Space co-hosts" — only "this person does". `host_space_id` is the
// column that expresses it, and it is single-valued (see ADR-905 for the two-Space gap).
//
// MEASURED STATE OF `host_space_id`, 2026-07-29, because it is easy to misread in both directions:
// it IS written by a UI path (lib/events/event-drafts.ts stamps space_id AND host_space_id when a
// draft names a Space), so it is not migration-only. But across production, 11 events carry it and
// ZERO have it differing from space_id — every writer sets the two equal. So today it is a
// redundant mirror of tenancy, which is why it contributes 0 rows beyond `space_id` here.
//
// That does NOT make it dead weight, and it should not be removed as such: it is the only column
// that CAN express "this event lives in Space A but is hosted by Space B", and keeping the read
// means the day a UI sets them independently, the calendar already honours it. 33 events have
// space_id with a null host_space_id, so the mirror is not even applied consistently — a
// consistency wart, not a bug, since both axes are read.

/** Resolve the owning calendar's day, not UTC's date or an event's true instant. A known
 * Space zone avoids a second metadata read; id-only callers read just that column. Null or
 * invalid zones retain the canonical HOME fallback. Explicit calendar windows bypass this. */
async function spaceCalendarDefaultFloor(
  admin: ReturnType<typeof createAdminClient>,
  spaceId: string,
  timeZone: string | null | undefined,
): Promise<string> {
  if (timeZone !== undefined) return upcomingEventFloor(new Date(), timeZone)
  // time_zone is part of the newer Space metadata tail (same boundary as spaces/store.ts).
  const { data, error } = await admin.from('spaces').select('time_zone').eq('id', spaceId).maybeSingle()
  if (error) throw error
  const row = data as unknown as { time_zone?: string | null } | null
  return upcomingEventFloor(new Date(), row?.time_zone)
}

/**
 * A space's events for its calendar tab (Events EC2), from `fromDay` (YYYY-MM-DD, inclusive) forward,
 * soonest first, deduped by id. An omitted fromDay uses this Space's own current day; an explicit
 * day/window stays exactly caller-selected. MEMBERSHIP (ADR-905) is three DECLARATIONS, never an inference:
 * tenancy (the event is homed here), the hosting axis (the event names this space via
 * host_space_id), and events accepted-SHARED to the space (EC3). Nothing keys on WHO OWNS the
 * space — see the block above. Same EVENT filters as the EC1 subscribe
 * feed (space_public_calendar_feed, recreated in lockstep by 20270125000000): only PUBLISHED,
 * public/unlisted events — so neither leaks a draft, private, or circle_only event, EVEN via
 * membership. The subscribed .ics stays live-only (passesCalendarGate). The on-page grid may pass
 * `paintCancelled` so a cancelled gathering can sit as footer text (LIVE-414, ADR-1455). Every
 * non-tenancy row re-applies the gate on its OWN columns (passesCalendarGate) AND its home space's
 * walling: membership is necessary, never sufficient. FAIL-SAFE: [] on any error / missing tenant.
 */
export async function listSpaceCalendarEvents(
  spaceId: string | null | undefined,
  opts: { fromDay?: string; toDay?: string; exhaustive?: boolean; limit?: number; paintCancelled?: boolean; timeZone?: string | null } = {},
): Promise<SpaceCalendarEvent[]> {
  const sid = spaceId ?? (await loadRootSpaceId())
  if (!sid) return []
  const limit = opts.limit ?? 300
  try {
    const admin = createAdminClient()
    const fromDay = opts.fromDay ?? (await spaceCalendarDefaultFloor(admin, sid, opts.timeZone)).slice(0, 10)
    const fromDayIso = `${fromDay}T00:00:00Z`
    // Exhaustive reads must name a finite, bounded month window; never sweep all future events.
    const toDay = opts.toDay
    const span = toDay ? (Date.parse(toDay) - Date.parse(fromDay)) / 86400000 : NaN
    if (opts.exhaustive && (!/^\d{4}-\d{2}-\d{2}$/.test(fromDay) || !toDay || !/^\d{4}-\d{2}-\d{2}$/.test(toDay) || !Number.isFinite(span) || span <= 0 || span > 62)) throw new Error('Invalid calendar window')
    // Membership (ADR-905): tenancy (space_id) + the hosting axis (host_space_id) + accepted
    // shares. Three DECLARATIONS that the event belongs to this Space. The owner-identity axes
    // ADR-898 added are gone; see the block above for why they can never come back.
    const awayIds = await acceptedShareEventIds(admin, sid, opts.exhaustive)

    // Owned events (tenancy — their home IS this space, which the page already resolved as
    // visible), events that NAME this space as host (their home may be ANY space, so they run
    // through the same home-space re-gate as shares), and accepted-share rows by id. Three reads
    // unioned in-app; the DB feed (space_public_calendar_feed) does the same UNION server-side.
    const readBranch = async (axis: 'owned' | 'hosted' | 'shared', ids: string[] = []) => {
      const rows: SharedCalendarEventRow[] = []
      const groups = axis === 'shared' ? Array.from({ length: Math.ceil(ids.length / 200) }, (_, i) => ids.slice(i * 200, i * 200 + 200)) : [[]]
      for (const group of groups) for (let offset = 0; ; offset += 500) {
        let query = admin.from('events').select(`${CALENDAR_COLS}, status, visibility, removed_at, space_id`)
          .eq('status', 'published').in('visibility', ['public', 'unlisted']).is('removed_at', null)
          .gte('starts_at', fromDayIso).order('starts_at', { ascending: true })
        query = axis === 'owned' ? query.eq('space_id', sid) : axis === 'hosted' ? query.eq('host_space_id', sid) : query.in('id', group)
        if (opts.exhaustive) query = query.lt('starts_at', `${toDay}T00:00:00Z`).order('id').range(offset, offset + 499)
        else query = query.limit(limit)
        const { data, error } = await query
        if (error) { if (opts.exhaustive) throw error; return { data: rows, error } }
        const page = (data ?? []) as SharedCalendarEventRow[]
        rows.push(...page)
        if (!opts.exhaustive || page.length < 500) break
      }
      return { data: rows, error: null }
    }
    const [owned, hosted, shared] = await Promise.all([readBranch('owned'), readBranch('hosted'), readBranch('shared', awayIds)])
    if (owned.error) return []

    // Re-gate the HOME space of every non-tenancy row (network + active; platform events and rows
    // whose home IS this space excepted) before the merge — hosting, cohosting, and shares are all
    // necessary-never-sufficient, and none may out-live its home space's walling.
    const awayRows: SharedCalendarEventRow[] = [
      ...(hosted.error ? [] : ((hosted.data as SharedCalendarEventRow[] | null) ?? [])),
      ...(shared.error ? [] : ((shared.data as SharedCalendarEventRow[] | null) ?? [])),
    ]
    const allowedHomes = await networkActiveHomeSpaceIds(
      admin,
      awayRows.map((e) => e.space_id).filter((id): id is string => !!id && id !== sid),
      opts.exhaustive,
    )
    allowedHomes.add(sid) // rows homed HERE were already gated by the page's own space resolve
    const gatedAway = filterSharedByHomeSpace(awayRows, allowedHomes)

    // UNION own + hosted + shared, re-gate each row on its OWN columns, dedupe, sort.
    return mergeSpaceCalendarRows(
      (owned.data as SpaceCalendarEventRow[] | null) ?? [],
      gatedAway,
      fromDayIso,
      opts.exhaustive ? Number.MAX_SAFE_INTEGER : limit,
      { paintCancelled: opts.paintCancelled === true },
    ).map(withVisibleLocation) // every reader of this is a public or cross-Space calendar (LIVE-4750)
  } catch (error) {
    if (opts.exhaustive) throw error
    return []
  }
}

/**
 * True when a space has at least one upcoming event the CALENDAR would show — its OWN published,
 * public/unlisted, non-cancelled upcoming event, OR one accepted-SHARED to it (EC3). Uses the SAME
 * per-event gate as listSpaceCalendarEvents so the tab never appears over an empty grid (a space whose
 * only upcoming events are drafts / private / circle_only, owned or shared, must NOT get the tab).
 * FAIL-SAFE: false on any error / missing tenant.
 */
export async function spaceHasPublicUpcomingEvents(spaceId: string | null | undefined, timeZone?: string | null): Promise<boolean> {
  const sid = spaceId ?? (await loadRootSpaceId())
  if (!sid) return false
  try {
    const admin = createAdminClient()
    const fromDayIso = await spaceCalendarDefaultFloor(admin, sid, timeZone)
    const { data: owned, error } = await admin
      .from('events')
      .select('id')
      .eq('space_id', sid)
      .eq('status', 'published')
      .eq('is_cancelled', false)
      .in('visibility', ['public', 'unlisted'])
      .is('removed_at', null)
      .gte('starts_at', fromDayIso)
      .limit(1)
    if (!error && Array.isArray(owned) && owned.length > 0) return true

    // No tenancy-owned upcoming event — does the rest of membership (ADR-905: the hosting axis and
    // accepted shares) surface one? MUST stay the SAME rule as listSpaceCalendarEvents, or the tab
    // hides over a non-empty grid or appears over an empty one. Gate on the event's OWN row AND its
    // HOME space (network + active; platform events and rows homed here excepted). Fetch candidates
    // (not limit(1)) since a candidate's home may be walled.
    const awayIds = await acceptedShareEventIds(admin, sid)

    // Both values below are interpolated into the `.or()` filter string, so both are UUID-guarded.
    const safeAwayIds = awayIds.filter((id) => UUID_RE.test(id))
    const membershipFilter = UUID_RE.test(sid)
      ? [
          `host_space_id.eq.${sid}`,
          safeAwayIds.length ? `id.in.(${safeAwayIds.join(',')})` : null,
        ].filter(Boolean).join(',')
      : null
    if (!membershipFilter) return false

    const { data: candidates, error: cErr } = await admin
      .from('events')
      .select('id, space_id')
      .or(membershipFilter)
      .eq('status', 'published')
      .eq('is_cancelled', false)
      .in('visibility', ['public', 'unlisted'])
      .is('removed_at', null)
      .gte('starts_at', fromDayIso)
    if (cErr || !Array.isArray(candidates) || candidates.length === 0) return false
    const rows = candidates as Array<{ id: string; space_id?: string | null }>
    const allowedHomes = await networkActiveHomeSpaceIds(
      admin,
      rows.map((e) => e.space_id).filter((id): id is string => !!id && id !== sid),
    )
    allowedHomes.add(sid)
    return rows.some((e) => e.space_id == null || allowedHomes.has(e.space_id))
  } catch {
    return false
  }
}

/**
 * The MASTER Frequency calendar (Events EC3): ALL upcoming published PUBLIC (never unlisted)
 * non-cancelled events across the network — the one authoritative read behind both the /events/calendar
 * grid and the master .ics feed. Delegates to public_calendar_feed(), which self-gates in-function
 * (the same set the .ics route renders), so the grid and the subscribed feed can never drift.
 * FAIL-SAFE: [] on any error. The RPC is in the regenerated types (ADR-246 closed), so it's typed.
 */
export async function listPublicCalendarEvents(): Promise<PublicCalendarEvent[]> {
  try {
    const { data, error } = await createAdminClient().rpc('public_calendar_feed')
    if (error || !Array.isArray(data)) return []
    return data.filter((e) => !e.is_cancelled)
  } catch {
    return []
  }
}

/**
 * The ANCHOR rows behind a set of series, read by id. The master calendar needs them and cannot get
 * them from the feed: public_calendar_feed() floors at `now() - 1 day`, so an established series'
 * anchor aged out of the window months ago while its children keep arriving, and a child row
 * carries `recurrence_type: 'none'` by DB CHECK. Without this read the calendar can group a series
 * (parent_event_id is enough for that) but cannot say how often it lands or how far it runs.
 *
 * GATED, not raw: the SQL filters mirror the master feed's own gate, and seriesAnchorIsLive()
 * re-applies it in JS on the way out (defence in depth, the shape ADR-899/903 asked for). The date
 * floor is the ONE clause deliberately dropped, because a past anchor date is why we are here.
 * Only cadence-carrying, parentless rows come back, and only the shape columns — nothing about an
 * anchor that the series' own public children do not already expose.
 *
 * FAIL-SAFE: [] on any error, which costs the strip its cadence labels and its computed dates and
 * never costs the grid an event.
 */
export async function listSeriesAnchors(ids: string[]): Promise<RepeatAnchorRow[]> {
  const want = [...new Set(ids)].filter(Boolean)
  if (want.length === 0) return []
  try {
    const { data, error } = await createAdminClient()
      .from('events')
      // `recurrence_rule` rides along (ADR-1299): the strip's chips and its computed future dates
      // both come from the anchor, and without it a fortnightly series would chip every week.
      .select('id, starts_at, recurrence_type, recurrence_until, recurrence_rule, is_cancelled, status, visibility, removed_at')
      .in('id', want)
      .is('parent_event_id', null)
      .eq('is_cancelled', false)
      .is('removed_at', null)
      .eq('visibility', 'public')
      .neq('recurrence_type', 'none')
    if (error || !Array.isArray(data)) return []
    const anchors: RepeatAnchorRow[] = data.map((r) => ({
      id: r.id,
      starts_at: r.starts_at,
      recurrence_type: r.recurrence_type,
      recurrence_until: r.recurrence_until,
      recurrence_rule: (r as { recurrence_rule?: string | null }).recurrence_rule ?? null,
      is_cancelled: r.is_cancelled,
      status: r.status,
      visibility: r.visibility,
      removed_at: r.removed_at,
    }))
    return anchors.filter(seriesAnchorIsLive)
  } catch {
    return []
  }
}

/**
 * A Space's live SERIES rows for its public website (LIVE-905): every published recurring anchor whatever
 * its start date, and every cancelled public row. An upcoming-only read loses an anchor the day its first
 * date passes while the series runs on for a year; the website draws the year, so it expands the anchor
 * itself (lib/sites/site-events.ts) and needs the cancelled children to leave their days empty. The same
 * publication gate as listEventsForSpace. FAIL-SAFE: [] on any error.
 */
export async function listSpaceSeriesRows(spaceId: string): Promise<SpaceEvent[]> {
  if (!spaceId) return []
  try {
    const { data, error } = await createAdminClient()
      .from('events')
      .select(COLS)
      .eq('space_id', spaceId)
      .eq('status', 'published')
      .in('visibility', ['public', 'unlisted'])
      .is('removed_at', null)
      .or('and(parent_event_id.is.null,recurrence_type.neq.none),is_cancelled.eq.true')
      .order('starts_at', { ascending: true })
      .limit(SERIES_WIDE_READ)
    if (error || !Array.isArray(data)) return []
    return data as unknown as SpaceEvent[]
  } catch {
    return []
  }
}

// ── Calendar engagement (Events EC2/EC4 polish): "N going" + cover, enriched OUTSIDE the feed RPCs ──

/** Per-event engagement shown on the calendar popup: the confirmed 'going' count (social proof) and the
 *  event's cover image URL. Kept separate from the calendar feed rows so the .ics feed contract and the
 *  two feed RPCs are untouched — this is a display-only enrichment over the ids already on the grid. */
interface CalendarEngagement {
  going: number
  coverUrl: string | null
  /** The host-picked focal point for that cover (events.theme.coverFocus) as a CSS
   *  object-position — the SAME value the event page hero applies, so a calendar/popup cover crops
   *  through the same point instead of dead center. Unset events resolve to the centered default. */
  coverFocus: string
}

/** PURE: tally CONFIRMED 'going' RSVP rows into a per-event count (ignores maybe/waitlist/cancelled,
 *  and ignores a request still awaiting the host).
 *
 *  ⚠️ `approval_status === 'pending'` is excluded here as well as in the query, and that redundancy is
 *  deliberate: this function is exported and the count it returns is the SAME social-proof number
 *  lib/events/going-counts.ts renders on the /events cards. If the two disagree, one event shows two
 *  different "N going" figures depending on which surface you opened (SCAN-512, ADR-1152). Filtering
 *  in only one place would leave the other caller free to pass unfiltered rows. */
export function tallyGoingByEvent(
  rows: Array<{ event_id: string; status?: string | null; approval_status?: string | null }>,
): Map<string, number> {
  const out = new Map<string, number>()
  for (const r of rows) {
    if ((r.status ?? '') !== 'going' || !r.event_id) continue
    if ((r.approval_status ?? '') === 'pending') continue
    out.set(r.event_id, (out.get(r.event_id) ?? 0) + 1)
  }
  return out
}

/** Engagement (going count + resolved cover URL) for a set of calendar event ids, in TWO reads
 *  (event_rsvps + events.cover_image_path). FAIL-SAFE to an empty map (a read error just drops the
 *  social-proof/cover, never the event). Cover URLs come from the public 'event-media' bucket (the same
 *  the event page uses), so no signed-URL round-trip. Every requested id gets an entry (default 0/null).
 *  `event_rsvps` / `cover_image_path` are typed reads (ADR-246 closed). */
export async function listCalendarEngagement(eventIds: string[]): Promise<Map<string, CalendarEngagement>> {
  const ids = [...new Set(eventIds)].filter(Boolean)
  const out = new Map<string, CalendarEngagement>()
  if (ids.length === 0) return out
  try {
    const admin = createAdminClient()
    const [rsvpRes, coverRes] = await Promise.all([
      // `approval_status` is SELECTED as well as filtered, so tallyGoingByEvent can re-check it. A
      // request awaiting the host is not a seat (SCAN-105), so it is not social proof either.
      admin
        .from('event_rsvps')
        .select('event_id, status, approval_status')
        .in('event_id', ids)
        .eq('status', 'going')
        .neq('approval_status', 'pending'),
      admin.from('events').select('id, cover_image_path, theme').in('id', ids),
    ])
    const going = tallyGoingByEvent(
      (rsvpRes.data as Array<{ event_id: string; status?: string | null; approval_status?: string | null }> | null) ?? [],
    )
    const coverPath = new Map<string, string | null>()
    const coverFocusById = new Map<string, string>()
    for (const r of (coverRes.data ?? [])) {
      coverPath.set(r.id, r.cover_image_path ?? null)
      coverFocusById.set(r.id, readEventCoverFocus(r.theme))
    }
    for (const id of ids) {
      const path = coverPath.get(id) ?? null
      let coverUrl: string | null = null
      if (path) {
        const { data: pub } = admin.storage.from('event-media').getPublicUrl(path)
        coverUrl = pub?.publicUrl ?? null
      }
      out.set(id, {
        going: going.get(id) ?? 0,
        coverUrl,
        coverFocus: coverFocusById.get(id) ?? DEFAULT_OBJECT_POSITION,
      })
    }
    return out
  } catch {
    return out
  }
}

/**
 * The space_id to stamp on a NEW event: the explicit owning space, else the root space (so the
 * existing single-tenant create flows default to root and behave exactly as today). Returns null
 * only if the root row is missing (pre-migration) — callers then omit the field, leaving the
 * column NULL, which the backfill later sweeps to root.
 */
export async function stampEventSpaceId(spaceId?: string | null): Promise<string | null> {
  return spaceId ?? (await loadRootSpaceId())
}

/**
 * Events that BELONG TO a space, soonest-upcoming first. Defaults to the root space (so a caller
 * that passes no spaceId reads the root's events, the canary). Filtered by space_id so an event
 * in space A can never resolve for space B. When `upcomingOnly`, only events starting from now.
 * When `fromDay` (YYYY-MM-DD, the Space's own wall clock), only events starting on or after that
 * day: the team calendar's floor (LIVE-467), so the `limit` cuts a bounded window rather than
 * the oldest N of everything a Space ever ran. When `toDay` (same shape, EXCLUSIVE), only events
 * starting before that day: the team calendar's ceiling (LIVE-480), so the window is closed at
 * both ends and the `limit` can only cut at an edge the caller named. When `newestFirst`, the rows
 * come latest-first so the `limit` drops the OLDEST rows in the window rather than the soonest
 * ones (callers re-sort).
 * FAIL-SAFE: [] on any error / missing tenant.
 */
export async function listEventsForSpace(
  spaceId?: string | null,
  opts: {
    limit?: number
    upcomingOnly?: boolean
    includeUnpublished?: boolean
    fromDay?: string
    toDay?: string
    newestFirst?: boolean
  } = {},
): Promise<SpaceEvent[]> {
  const sid = spaceId ?? (await loadRootSpaceId())
  if (!sid) return []
  const limit = opts.limit ?? 50
  try {
    let q = createAdminClient().from('events').select(COLS).eq('space_id', sid)
    // 🔴 THE PUBLICATION GATE, AND WHY IT IS THE DEFAULT RATHER THAN AN OPTION EACH CALLER ADDS.
    //
    // This reads through the SERVICE-ROLE client, so RLS is bypassed and this query is the only
    // gate there is. It had none. `SpaceEvent.status` has carried the comment "public readers
    // filter on it" since it was added — and not one of them did: the public Space profile blocks
    // (entity-cta.tsx, and entity-offerings.tsx before LIVE-067 retired it), the SpaceEvents
    // block (lib/spaces/content-data.ts) and the public hero stat (lib/spaces/profile-stats.ts) all
    // rendered whatever came back, so an unpublished DRAFT or a `private` event on a Space showed
    // up on that Space's PUBLIC page. A contract written in a comment that nothing enforces is not
    // a contract; nine callers each remembering to filter is the same bet, nine times.
    //
    // So the safe read is what you get by asking for nothing, and seeing unpublished rows is the
    // thing you opt into. Exactly one caller does — the operator's own Space console calendar,
    // which badges drafts on purpose (app/(main)/spaces/[slug]/settings/calendar/page.tsx).
    if (!opts.includeUnpublished) {
      q = q
        .eq('status', 'published')
        .in('visibility', ['public', 'unlisted'])
        .is('removed_at', null)
    }
    if (opts.upcomingOnly) q = q.gte('starts_at', upcomingEventFloor())
    // The floor is a day in the Space's own wall clock, written the way the column is (the same
    // shape upcomingEventFloor produces), so it compares against starts_at's UTC parts correctly.
    if (opts.fromDay && /^\d{4}-\d{2}-\d{2}$/.test(opts.fromDay)) q = q.gte('starts_at', seriesUpcomingFloor(opts.fromDay))
    // The ceiling is written the same way and is exclusive: the first instant of `toDay` is out.
    if (opts.toDay && /^\d{4}-\d{2}-\d{2}$/.test(opts.toDay)) q = q.lt('starts_at', seriesUpcomingFloor(opts.toDay))
    const { data, error } = await q.order('starts_at', { ascending: !opts.newestFirst }).limit(limit)
    if (error) return []
    // The typed rows carry starts_at as string|null and join_mode as plain string; SpaceEvent keeps
    // the narrower app-facing shape every caller already consumes.
    return (data as SpaceEvent[] | null) ?? []
  } catch {
    return []
  }
}

/** Copy a builder cover (LIVE-3482, lib/feature-builder/covers.ts) into the event-media bucket under the poster's own
 *  prefix, and answer the storage path createEvent takes as coverImagePath. Each event gets its OWN copy, because the
 *  gallery editor deletes the bytes of a photo it drops; a shared file would vanish from every other event. The photo
 *  is read from the site's own public folder over HTTP (public/ is not in a server function's bundle). FAIL-SAFE: any
 *  miss answers null and the event posts with the plain poster, never fails. */
export async function copyBuilderCover(coverSrc: string, ownerId: string): Promise<string | null> {
  if (!/^\/images\/starter-circles\/[a-z-]+\.jpg$/.test(coverSrc) || !ownerId) return null
  try {
    const origin =
      process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : process.env.NEXT_PUBLIC_APP_URL || 'https://frequencylocal.com'
    const res = await fetch(new URL(coverSrc, origin), { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('image/jpeg')) return null
    const bytes = new Uint8Array(await res.arrayBuffer())
    if (bytes.byteLength === 0 || bytes.byteLength > 10 * 1024 * 1024) return null
    const path = `${ownerId}/covers/${crypto.randomUUID()}.jpg`
    const { error } = await createAdminClient().storage.from('event-media').upload(path, bytes, { contentType: 'image/jpeg', upsert: false })
    if (error) {
      console.error('[copyBuilderCover] event-media upload failed', { message: error.message, coverSrc })
      return null
    }
    return path
  } catch {
    return null
  }
}
