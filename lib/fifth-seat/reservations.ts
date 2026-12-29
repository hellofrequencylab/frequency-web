import 'server-only'

// THE FIFTH SEAT RECORD (LIVE-4599). The one file that reads and writes fifth_seats and fifth_seat_events.
//
// authz-delegated: server-only, service role. Both tables deny every browser role, so nothing reaches them
// except through here, and every caller has already resolved who is asking:
//   - the reserve page passes the signed-in person's own profile id (lib/fifth-seat/reserve-flow.ts);
//   - the Console pages sit behind requireAdmin.
// No function here takes an id straight from a browser, and none returns an email address.
//
// The two writes are database functions (migration 20270350800000), so a seat and its log line are saved
// in one transaction and two taps at the same moment still make one seat. The rules they hold are the ones
// lib/fifth-seat/core.ts states: one seat per person, the inviter written once and never the holder.

import { createAdminClient } from '@/lib/supabase/admin'
import { asWebRole, isStaff } from '@/lib/core/roles'
import { isListableInDirectory } from '@/lib/connections/directory-visibility'
import { loadPeopleClasses } from '@/lib/metrics/people'
import type { PersonClass } from '@/lib/metrics/core'
import { isFifthSeatEventKind, isFifthSeatStatus, type FifthSeatEventKind, type FifthSeatStatus, type SeatPersonCard } from './core'

export interface FifthSeat {
  id: string
  /** The holder. */
  profileId: string
  status: FifthSeatStatus
  /** The person whose link they arrived on, or null. */
  invitedBy: string | null
  /** Their place in line. */
  reservedAt: string
  notifyOkAt: string | null
}

export interface FifthSeatEvent {
  id: string
  seatId: string
  kind: FifthSeatEventKind
  actorProfileId: string | null
  createdAt: string
}

/** A person as the Fifth Seat reads them on the server. Only `name`, `handle` and `avatarUrl` may reach a page. */
export interface SeatPerson {
  id: string
  name: string
  handle: string
  avatarUrl: string | null
  /** When their account was made. */
  joinedAt: string | null
  /** Platform staff: their link opens the page while reservations are closed. */
  isStaff: boolean
  /** False when they keep their profile out of the Community directory. Count them, never name them. */
  listed: boolean
  /** A suspended account. Its personal link opens nothing and its name is shown nowhere. */
  suspended: boolean
}

/** The part of a person a page may show. Call it only for a person who is `listed`, or who shared their own link. */
export function seatPersonCard(person: SeatPerson): SeatPersonCard {
  return { name: person.name, handle: person.handle, avatarUrl: person.avatarUrl }
}

const SEAT_COLUMNS = 'id, profile_id, status, invited_by, reserved_at, notify_ok_at'
const PAGE = 1000
/** The most pages one read may take. A read that needs more stops with an error, never with a short answer. */
const MAX_PAGES = 40
const ID_CHUNK = 200

// ── Reading a whole table ────────────────────────────────────────────────────────────────────────────
// The numbers this file feeds decide things (the line of 300, a frozen read), so a long read has two rules.
//
// 1. A PAGE STARTS WHERE THE LAST ONE ENDED, never at a row number. A seat that comes back mid-read moves to
//    the end of the line, and an account that is removed takes its rows with it. Either one shifts every row
//    number after it, so a numbered page would skip a row or read one twice. A page that starts after the
//    last row it saw cannot be shifted.
// 2. A READ NEVER ENDS ON A GUESS. The server may hand back fewer rows than a page asks for, so a short page
//    does not mean the end. Each page also asks how many rows were still to come, and the read ends when it
//    has them all. One that would need more than MAX_PAGES throws: a short count must not pass for a whole one.

/** Where a page ended: the time it is ordered by, exactly as the database wrote it, and the row's id. */
interface PageEnd {
  at: string
  id: string
}

/** The rows after `end`, as a filter. The time is quoted because it carries a colon, a dot and a plus sign. */
function rowsAfter(column: 'reserved_at' | 'created_at', end: PageEnd): string {
  return `${column}.gt."${end.at}",and(${column}.eq."${end.at}",id.gt.${end.id})`
}

/** `left` is how many rows were still to come when this page was asked for, or null when the server did not say. */
function wasLastPage(got: number, left: number | null): boolean {
  return got === 0 || (left !== null && got >= left)
}

function tooLong(table: string): Error {
  return new Error(`${table} read needs more than ${MAX_PAGES} pages: raise MAX_PAGES in lib/fifth-seat/reservations.ts`)
}

/** A one-request read: the server matched `matched` rows and handed back `got`. Fewer than it should is an error, not an answer. */
function refuseShortAnswer(table: string, got: number, matched: number | null, most: number): void {
  if (matched !== null && got < Math.min(matched, most)) throw new Error(`${table} read came back short: ${got} of ${matched} rows`)
}

interface SeatRow {
  id: string
  profile_id: string
  status: string
  invited_by: string | null
  reserved_at: string
  notify_ok_at: string | null
}

interface EventRow {
  id: string
  seat_id: string
  kind: string
  actor_profile_id: string | null
  created_at: string
}

function toSeat(row: SeatRow): FifthSeat | null {
  if (!isFifthSeatStatus(row.status)) return null
  return {
    id: row.id,
    profileId: row.profile_id,
    status: row.status,
    invitedBy: row.invited_by,
    reservedAt: row.reserved_at,
    notifyOkAt: row.notify_ok_at,
  }
}

/** The seat this person has, in any status, or null. */
export async function getSeatFor(profileId: string): Promise<FifthSeat | null> {
  const { data, error } = await createAdminClient().from('fifth_seats').select(SEAT_COLUMNS).eq('profile_id', profileId).maybeSingle()
  if (error) throw new Error(`fifth_seats read failed: ${error.message}`)
  return data ? toSeat(data) : null
}

/** One seat by its id, or null. The id is what a personal link carries (lib/fifth-seat/invite.ts). */
export async function getSeatById(seatId: string): Promise<FifthSeat | null> {
  const { data, error } = await createAdminClient().from('fifth_seats').select(SEAT_COLUMNS).eq('id', seatId).maybeSingle()
  if (error) throw new Error(`fifth_seats read failed: ${error.message}`)
  return data ? toSeat(data) : null
}

function readResult(value: unknown): { seatId: string | null; flag: boolean } {
  const record = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
  return {
    seatId: typeof record.seat_id === 'string' ? record.seat_id : null,
    flag: record.created === true || record.released === true,
  }
}

type ReserveResult =
  /** `created` is false when they already held a seat: nothing changed, and nothing should be sent. */
  | { ok: true; seat: FifthSeat; created: boolean }
  | { ok: false }

/**
 * Reserve a seat for `profileId`, which the caller took from the session. `invitedBy` is the holder of the
 * link they arrived on; the database ignores it when a seat already exists and when it is the person themself.
 */
export async function reserveSeat(input: { profileId: string; invitedBy: string | null }): Promise<ReserveResult> {
  const db = createAdminClient()
  const args = input.invitedBy ? { p_profile_id: input.profileId, p_invited_by: input.invitedBy } : { p_profile_id: input.profileId }
  let { data, error } = await db.rpc('fifth_seat_reserve', args)
  // The inviter's account went away between the page load and the tap: the seat matters more than the link.
  if (error?.code === '23503' && input.invitedBy) {
    ;({ data, error } = await db.rpc('fifth_seat_reserve', { p_profile_id: input.profileId }))
  }
  if (error) {
    console.error('[fifth-seat] reserve failed', error.code, error.message)
    return { ok: false }
  }
  const { seatId, flag } = readResult(data)
  const seat = seatId ? await getSeatById(seatId) : null
  return seat ? { ok: true, seat, created: flag } : { ok: false }
}

/** Let go of a reserved seat. False when there was nothing to let go. */
export async function releaseSeat(profileId: string): Promise<{ released: boolean }> {
  const { data, error } = await createAdminClient().rpc('fifth_seat_release', { p_profile_id: profileId })
  if (error) {
    console.error('[fifth-seat] release failed', error.code, error.message)
    return { released: false }
  }
  return { released: readResult(data).flag }
}

/** Every seat, first in line first, whatever its status. Callers filter with `holdsSeat`. */
async function listSeats(): Promise<FifthSeat[]> {
  const db = createAdminClient()
  // By id: a seat that came back while the read ran is met twice, and the later meeting is the true one.
  const seats = new Map<string, FifthSeat>()
  let end: PageEnd | null = null
  for (let page = 0; ; page++) {
    if (page === MAX_PAGES) throw tooLong('fifth_seats')
    const from = db.from('fifth_seats').select(SEAT_COLUMNS, { count: 'exact' })
    const { data, count, error } = await (end ? from.or(rowsAfter('reserved_at', end)) : from)
      .order('reserved_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(PAGE)
    if (error) throw new Error(`fifth_seats read failed: ${error.message}`)
    const rows: SeatRow[] = data ?? []
    for (const row of rows) {
      const seat = toSeat(row)
      if (!seat) continue
      seats.delete(seat.id)
      seats.set(seat.id, seat)
    }
    if (wasLastPage(rows.length, count)) break
    const lastRow = rows[rows.length - 1]
    end = { at: lastRow.reserved_at, id: lastRow.id }
  }
  return [...seats.values()]
}

/** The seats of the people who arrived on this person's link, first in line first. One page: the first 1,000. */
export async function listSeatsInvitedBy(profileId: string): Promise<FifthSeat[]> {
  const { data, count, error } = await createAdminClient()
    .from('fifth_seats')
    .select(SEAT_COLUMNS, { count: 'exact' })
    .eq('invited_by', profileId)
    .order('reserved_at', { ascending: true })
    .limit(PAGE)
  if (error) throw new Error(`fifth_seats read failed: ${error.message}`)
  const rows: SeatRow[] = data ?? []
  refuseShortAnswer('fifth_seats', rows.length, count, PAGE)
  return rows.map(toSeat).filter((seat): seat is FifthSeat => seat !== null)
}

/**
 * The whole log, oldest first. What a read at a cut-off replays (lib/fifth-seat/cutoff.ts). The database
 * does the ordering, to the microsecond it stamped each line with; nothing here sorts by a parsed time.
 */
export async function listSeatEvents(): Promise<FifthSeatEvent[]> {
  const db = createAdminClient()
  const events: FifthSeatEvent[] = []
  let end: PageEnd | null = null
  for (let page = 0; ; page++) {
    if (page === MAX_PAGES) throw tooLong('fifth_seat_events')
    const from = db.from('fifth_seat_events').select('id, seat_id, kind, actor_profile_id, created_at', { count: 'exact' })
    const { data, count, error } = await (end ? from.or(rowsAfter('created_at', end)) : from)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(PAGE)
    if (error) throw new Error(`fifth_seat_events read failed: ${error.message}`)
    const rows: EventRow[] = data ?? []
    for (const row of rows) {
      if (!isFifthSeatEventKind(row.kind)) continue
      events.push({ id: row.id, seatId: row.seat_id, kind: row.kind, actorProfileId: row.actor_profile_id, createdAt: row.created_at })
    }
    if (wasLastPage(rows.length, count)) break
    const lastRow = rows[rows.length - 1]
    end = { at: lastRow.created_at, id: lastRow.id }
  }
  return events
}

/** The people behind a set of profile ids. A missing or deleted profile is simply absent from the map. */
export async function loadSeatPeople(profileIds: readonly string[]): Promise<Map<string, SeatPerson>> {
  const ids = [...new Set(profileIds.filter(Boolean))]
  const people = new Map<string, SeatPerson>()
  const db = createAdminClient()
  for (let start = 0; start < ids.length; start += ID_CHUNK) {
    const { data, count, error } = await db
      .from('profiles')
      .select('id, display_name, handle, avatar_url, created_at, web_role, directory_visible, ghost_mode, suspended_at', { count: 'exact' })
      .in('id', ids.slice(start, start + ID_CHUNK))
    if (error) throw new Error(`profiles read failed: ${error.message}`)
    refuseShortAnswer('profiles', (data ?? []).length, count, ID_CHUNK)
    for (const row of data ?? []) {
      people.set(row.id, {
        id: row.id,
        name: row.display_name,
        handle: row.handle,
        avatarUrl: row.avatar_url,
        joinedAt: row.created_at,
        isStaff: isStaff(asWebRole(row.web_role)),
        listed: isListableInDirectory(row) && !row.suspended_at,
        suspended: Boolean(row.suspended_at),
      })
    }
  }
  return people
}

export interface ClassedSeat extends FifthSeat {
  /** Who the holder is to a count (lib/metrics/core.ts classifyPerson), or null when no class is on record. */
  personClass: PersonClass | null
}

/**
 * Every seat with the class of its holder. This reads every profile and every sign-in record
 * (lib/metrics/people.ts), so a caller either sits behind a staff gate or caches what it derives. Only a
 * class leaves here, never an address.
 *
 * `signInsRead` is false when the sign-in records could not be read. Test and unconfirmed accounts then
 * read as real, so a count made from this answer must say so beside the number.
 */
export async function listClassedSeats(): Promise<{ seats: ClassedSeat[]; signInsRead: boolean }> {
  const [seats, people] = await Promise.all([listSeats(), loadPeopleClasses()])
  return {
    seats: seats.map((seat) => ({ ...seat, personClass: people.byProfile.get(seat.profileId) ?? null })),
    signInsRead: people.signInsRead,
  }
}

export interface SeatEventCount {
  /** How many times the event was recorded. */
  events: number
  /** How many different signed-in people it was recorded for. A signed-out press has nobody to count. */
  people: number
}

/**
 * How often each Fifth Seat event (`fifthseat.*`) was recorded over the last `days` days. Counts only:
 * the Console page reads this to show how many presses of Reserve became a seat.
 * A missing aggregate is unavailable (null), never a successful empty reading.
 */
export async function countSeatEvents(days: number): Promise<Map<string, SeatEventCount> | null> {
  const { data, error } = await createAdminClient().rpc('engagement_event_counts', { _days: days })
  if (error?.code === 'PGRST202') {
    console.warn('[fifth-seat] Activity counts unavailable', error.code)
    return null
  }
  if (error) throw new Error(`engagement_event_counts failed: ${error.message}`)
  const counts = new Map<string, SeatEventCount>()
  for (const row of data ?? []) {
    if (row.event_type.startsWith('fifthseat.')) counts.set(row.event_type, { events: Number(row.events), people: Number(row.actors) })
  }
  return counts
}

// ── Frozen reads ─────────────────────────────────────────────────────────────────────────────────────
// A read at a cut-off, once frozen, is kept as one JSON text in platform_settings so the same cut-off
// answers with the same numbers for good. lib/fifth-seat/cutoff.ts owns the shape; this file only stores it.
const SAVED_READS_KEY = 'fifth_seat_reads'

/** The frozen reads as saved. `stamp` marks that save, so a write can prove nothing was saved after it. */
interface SavedReadsRow {
  /** The saved text, or null when no read has been kept yet. */
  value: string | null
  /** When that text was saved, exactly as the database gave it. Null when there is no row yet. */
  stamp: string | null
}

/** The frozen reads as saved, with the stamp a later save hands back. */
export async function loadSavedReads(): Promise<SavedReadsRow> {
  const { data, error } = await createAdminClient().from('platform_settings').select('value, updated_at').eq('key', SAVED_READS_KEY).maybeSingle()
  if (error) throw new Error(`platform_settings read failed: ${error.message}`)
  return { value: data?.value ?? null, stamp: data?.updated_at ?? null }
}

/** `changed` means someone else saved after `stamp` was read: load again, freeze again, and try once more. */
type SaveReadsResult = 'saved' | 'changed' | 'failed'

/**
 * Keep the frozen reads, but only if nobody has saved since `stamp` was read (loadSavedReads). `savedBy`
 * is the staff member who froze one, from their session.
 *
 * WHY IT IS NOT A PLAIN OVERWRITE. Every frozen day lives in one text. Two staff freezing two different
 * days at the same moment each start from the same saved text, and the second plain write would keep its
 * own day and silently drop the first one: a frozen read, gone. So the write names the save it started
 * from. With no row yet it inserts, and loses to an insert that got there first. With a row it updates
 * only while the row still carries that stamp. Either way the loser is told `changed` and writes nothing.
 */
export async function saveSavedReads(value: string, savedBy: string | null, stamp: string | null): Promise<SaveReadsResult> {
  const admin = createAdminClient()
  if (stamp === null) {
    const { error } = await admin
      .from('platform_settings')
      .insert({ key: SAVED_READS_KEY, value, updated_at: new Date().toISOString(), updated_by: savedBy })
    if (!error) return 'saved'
    // 23505: the key is unique, so someone else made the row first.
    if (error.code === '23505') return 'changed'
    console.error('[fifth-seat] saving a frozen read failed', error.code, error.message)
    return 'failed'
  }
  // The new stamp is always later than the one it replaces, so two saves can never carry the same one.
  const next = new Date(Math.max(Date.now(), Date.parse(stamp) + 1)).toISOString()
  const { data, error } = await admin
    .from('platform_settings')
    .update({ value, updated_at: next, updated_by: savedBy })
    .eq('key', SAVED_READS_KEY)
    .eq('updated_at', stamp)
    .select('key')
  if (error) {
    console.error('[fifth-seat] saving a frozen read failed', error.code, error.message)
    return 'failed'
  }
  return data.length === 1 ? 'saved' : 'changed'
}
