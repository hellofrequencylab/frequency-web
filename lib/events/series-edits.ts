// "THIS AND ALL FUTURE DATES", FOR THE DATES NOT MADE YET (LIVE-4816).
//
// A series keeps HORIZON_DAYS of real dates and makes the rest nightly from its FIRST date. An edit from a
// later date reached only the dates that existed, so newer ones came back with the old time, place and price.
// Each such edit is kept as one row: the day it starts from and what the event is from then on. Making a date
// reads the latest row on or before its day. A "this event" edit writes none, so it can never spread.
//
// Kept apart from the edited date on purpose: that date can later be changed on its own, or deleted.
// A saved row also behaves like any other later date: an earlier "all future" edit replaces its content, and
// moves its time only where the two matched (`followedTimes`).
//
// Who hosts, which Space, published or not: those stay the first date's, always as they are now.
//
// The client is passed in, so this module opens no service-role door of its own.

import { followedTimes, type EventTimes } from '@/lib/events/series-times'

const DAY = 86_400_000

const FOLLOWED = [
  'title', 'description', 'location', 'visibility', 'price_cents', 'currency', 'capacity', 'join_mode',
  'rsvp_requires_approval', 'category', 'energy_tag', 'time_zone', 'cover_image_path', 'gallery_image_paths',
  'theme', 'details', 'attendance_mode', 'online_url', 'venue_name', 'street', 'city', 'region', 'country',
  'postal_code', 'geog', 'hide_address',
] as const

export interface SeriesEdit {
  /** YYYY-MM-DD, in the wall-clock-as-UTC convention every series date uses. */
  from_day: string
  /** The followed columns, plus the edited date's `starts_at`, which its booking window is measured from. */
  content: Record<string, unknown>
  journey_id: string | null
  clock_ms: number
  length_ms: number | null
}

// The table postdates the generated types (ADR-246).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = (db: object) => (db as { from: (t: string) => any }).from('event_series_edits')
const missing = (e: { code?: string } | null | undefined) => e?.code === '42P01' || e?.code === 'PGRST205'

const clockOf = (iso: string) => ((Date.parse(iso) % DAY) + DAY) % DAY
const lengthOf = (t: EventTimes) => (t.starts_at && t.ends_at ? Date.parse(t.ends_at) - Date.parse(t.starts_at) : null)
const onDay = (day: string, clock: number, length: number | null): EventTimes => {
  const start = Date.parse(`${day}T00:00:00.000Z`) + clock
  return { starts_at: new Date(start).toISOString(), ends_at: length === null ? null : new Date(start + length).toISOString() }
}

/** The edits of one series, earliest first. None while the table is not there yet. Throws when they could not be read. */
export async function readSeriesEdits(db: object, anchorId: string): Promise<SeriesEdit[]> {
  const { data, error } = await table(db)
    .select('from_day, content, journey_id, clock_ms, length_ms')
    .eq('anchor_id', anchorId)
    .order('from_day', { ascending: true })
  if (missing(error)) return []
  if (error) throw new Error('The edits to this series could not be read.')
  return (data ?? []) as SeriesEdit[]
}

/** PURE. The edit in force on `day`, or null when the first date still speaks for it. */
export function editOn(edits: readonly SeriesEdit[], day: string): SeriesEdit | null {
  return edits.reduce<SeriesEdit | null>((best, e) => (e.from_day <= day && (!best || e.from_day > best.from_day) ? e : best), null)
}

/** PURE. The columns and the start and length a date on `start`'s day takes from `edit`. */
export function fromEdit(edit: SeriesEdit, start: Date) {
  const day = start.toISOString().slice(0, 10)
  return {
    columns: { ...edit.content, journey_id: edit.journey_id },
    start: new Date(Date.parse(`${day}T00:00:00.000Z`) + edit.clock_ms),
    durationMs: edit.length_ms,
  }
}

/**
 * Call after a date is saved for "this and all future dates", with its times as they were before (null when
 * the save did not carry a time). Throws when the edit could not be kept, so the save can say so.
 */
export async function keepSeriesEdit(db: object, eventId: string, before: EventTimes | null): Promise<void> {
  const { data, error } = await (db as { from: (t: string) => ReturnType<typeof table> })
    .from('events')
    .select(['starts_at', 'ends_at', 'slug', 'parent_event_id', 'journey_id', ...FOLLOWED].join(', '))
    .eq('id', eventId)
    .maybeSingle()
  if (error) throw new Error('The edited date could not be read.')
  const row = data as (Record<string, unknown> & EventTimes & { slug: string; parent_event_id: string | null; journey_id: string | null }) | null
  if (!row?.starts_at) return
  const anchorId = row.parent_event_id ?? eventId
  const edits = await readSeriesEdits(db, anchorId)

  const content: Record<string, unknown> = { starts_at: row.starts_at }
  for (const col of FOLLOWED) {
    // The same caveat as occurrenceRow: only the text form of a map point can be written back.
    if (row[col] !== undefined && !(col === 'geog' && row[col] !== null && typeof row[col] !== 'string')) content[col] = row[col]
  }
  const times = (day: string, clock: number, length: number | null) => {
    const was = onDay(day, clock, length)
    const now = (before && followedTimes(was, before, row)) ?? was
    return { clock_ms: clockOf(now.starts_at as string), length_ms: lengthOf(now) }
  }

  const rows: SeriesEdit[] = []
  // The day this date was MADE for: a date moved from Thursday to Friday still answers for its Thursday.
  const day = row.slug.match(/-(\d{4}-\d{2}-\d{2})$/)?.[1] ?? row.starts_at.slice(0, 10)
  if (row.parent_event_id) {
    const inForce = editOn(edits, day)
    let was = inForce && { clock: inForce.clock_ms, length: inForce.length_ms }
    if (!was) {
      const { data: first, error: firstErr } = await (db as { from: (t: string) => ReturnType<typeof table> })
        .from('events').select('starts_at, ends_at').eq('id', anchorId).maybeSingle()
      if (firstErr || !first?.starts_at) throw new Error('The first date could not be read.')
      was = { clock: clockOf(first.starts_at), length: lengthOf(first) }
    }
    rows.push({ from_day: day, content, journey_id: row.journey_id, ...times(day, was.clock, was.length) })
  }
  // The first date comes before every edit, wherever it has been moved to.
  for (const e of edits) {
    if (row.parent_event_id && e.from_day <= day) continue
    rows.push({ from_day: e.from_day, content, journey_id: row.journey_id, ...times(e.from_day, e.clock_ms, e.length_ms) })
  }
  if (!rows.length) return

  const { error: writeErr } = await table(db).upsert(
    rows.map((r) => ({ anchor_id: anchorId, ...r, updated_at: new Date().toISOString() })),
    { onConflict: 'anchor_id,from_day' },
  )
  if (missing(writeErr)) {
    console.warn('[keepSeriesEdit] event_series_edits is not there yet; new dates follow the first date')
    return
  }
  if (writeErr) throw new Error('The edit could not be kept for later dates.')
}
