// THE READ AT A CUT-OFF (LIVE-4606). Pure: no database, no session, and no clock except a `now` it is handed.
//
// On a set day the owner reads one number, reservations by real people, and decides whether the program
// goes on. That number has to be the same whoever reads it and whenever they read it again. Three things
// make it so:
//
//   1. THE REPLAY. Who held a seat at the cut-off comes from the seat log, read up to the cut-off and no
//      further. A reservation made later, or a seat let go later, is a later line: it cannot change the answer.
//   2. ONLY REAL PEOPLE COUNT. The tally is `tallySeats` (./core.ts). Staff, test, system and unconfirmed
//      accounts stand beside the number, never inside it.
//   3. THE FREEZE. The log fixes WHO held a seat. It does not fix what kind of account they are: after the
//      cut-off an account can confirm its address, be marked a test account, or be deleted (which removes
//      its seat and its lines). So a read is permanent only once a staff member freezes it. From then on the
//      saved numbers are the answer for that day, and nothing computes them again.
//
// A cut-off is a calendar day, and it means the END of that day in the business's time zone (Pacific,
// lib/time/home-zone.ts). A frozen read holds numbers and profile ids only: never a name, never an address.

import { addDays, dayStart, type PersonClass } from '@/lib/metrics/core'
import { isDay } from '@/lib/ops/goals-core'
import { z } from '@/lib/validation'
import { countsTowardTest, holdsSeat, isFifthSeatStatus, tallySeats, type FifthSeatStatus, type SeatTally } from './core'
import type { ClassedSeat, FifthSeatEvent } from './reservations'

// ── The cut-off ──────────────────────────────────────────────────────────────────────────────────────

/** Where the read lives in the Console. The freeze refreshes this path and a frozen day links back to it. */
export const READ_CONSOLE_PATH = '/admin/fifth-seat'

/** A cut-off as the Console takes it: a real calendar day written YYYY-MM-DD, and nothing else. */
export const cutoffDaySchema = z.string().refine(isDay, 'Use a real date')

/** The cut-off day in a raw `?cutoff=` value, or null. Parsed strictly: anything else is no cut-off chosen. */
export function parseCutoffDay(raw: string | null | undefined): string | null {
  const parsed = cutoffDaySchema.safeParse(raw)
  return parsed.success ? parsed.data : null
}

/**
 * The instant a cut-off day is over: the first instant of the next day in Pacific time. A line stamped
 * before it is inside the day; a line stamped at it or later belongs to the next day. `dayStart` owns the
 * time-zone math, so a day that gains or loses an hour for daylight saving is still read whole.
 */
function cutoffEndsAt(day: string): Date {
  if (!isDay(day)) throw new Error('a cut-off must be a calendar day')
  return dayStart(addDays(day, 1))
}

/** Is the cut-off day over? A read of a day that is still running is a count so far, never one to freeze. */
export function dayHasEnded(day: string, now: Date): boolean {
  return now.getTime() >= cutoffEndsAt(day).getTime()
}

// ── The replay ───────────────────────────────────────────────────────────────────────────────────────

type LogLine = Pick<FifthSeatEvent, 'seatId' | 'kind' | 'createdAt'>

/**
 * The seats that held a place in line at the cut-off, from the log alone: seat id to the status that held
 * it. A seat held a place when its last line before `end` is `reserved` or `paid`. `released` and
 * `refunded` let it go; `claimed` and `exported` change nothing. A line at `end` or after it is never
 * read, which is the whole promise: nothing that happens later can change the answer.
 *
 * The newest line wins by its time, and by its place in the log when two lines share a time (the log
 * arrives oldest first, see listSeatEvents in ./reservations.ts). A line whose time cannot be read is an
 * error, not a guess: the database stamps every line, so it should never happen.
 */
export function seatsHeldAt(log: ReadonlyArray<LogLine>, end: Date): Map<string, FifthSeatStatus> {
  const endMs = end.getTime()
  if (!Number.isFinite(endMs)) throw new Error('the cut-off is not a readable time')
  const last = new Map<string, { status: FifthSeatStatus; at: number }>()
  for (const line of log) {
    const kind = line.kind
    if (!isFifthSeatStatus(kind)) continue
    const at = Date.parse(line.createdAt)
    if (!Number.isFinite(at)) throw new Error(`a seat log line has no readable time (seat ${line.seatId})`)
    if (at >= endMs) continue
    const seen = last.get(line.seatId)
    if (!seen || at >= seen.at) last.set(line.seatId, { status: kind, at })
  }
  const held = new Map<string, FifthSeatStatus>()
  for (const [seatId, { status }] of last) {
    if (holdsSeat(status)) held.set(seatId, status)
  }
  return held
}

// ── The read ─────────────────────────────────────────────────────────────────────────────────────────

/** The numbers of one read. This is what a frozen read keeps: counts and inviter profile ids, never a name. */
export interface ReadNumbers {
  /** The seats that held a place at the cut-off, by who holds them. `real` is the number that counts. */
  tally: SeatTally
  /** Real seats by the person whose link the holder arrived on, most first. Only real seats are counted. */
  inviters: Array<{ inviterId: string; seats: number }>
  /** Real seats that arrived on no link. `tally.real` is always `noLink` plus every inviter's seats. */
  noLink: number
  /** Seats left out because the log has no line for them. See `readAtCutoff`. */
  unlogged: number
}

export interface SeatRead extends ReadNumbers {
  /** The cut-off day, YYYY-MM-DD. */
  day: string
  /** False when the sign-in records could not be read: test and unconfirmed accounts may then sit in `real`. */
  signInsRead: boolean
}

type ReadSeat = Pick<ClassedSeat, 'id' | 'profileId' | 'invitedBy' | 'reservedAt' | 'personClass'>

/**
 * The read at the end of `day`. `seats` says who holds each seat and whose link they came on (`invitedBy`
 * is written once and never changes); the log says which of them held a place at the cut-off. A holder's
 * class is today's, which is why a read can still move until it is frozen.
 *
 * A SEAT WITH NO LINE IN THE LOG is left out and counted in `unlogged`. It should never happen: the
 * database writes a seat and its first line in one transaction. If it ever does, the log is the only
 * record of WHEN a seat held a place, and the seat's own row cannot stand in for it (its status is
 * today's, not the cut-off's). So the gap is shown beside the read instead of being guessed away. Only a
 * seat whose own row says it was reserved by the cut-off is counted there: a seat made later was never
 * part of this read.
 *
 * A log line for a seat that is not in `seats` (its account was removed between the two reads) is ignored.
 */
export function readAtCutoff(input: {
  day: string
  log: ReadonlyArray<LogLine>
  seats: ReadonlyArray<ReadSeat>
  signInsRead: boolean
}): SeatRead {
  const end = cutoffEndsAt(input.day)
  const held = seatsHeldAt(input.log, end)
  const logged = new Set<string>()
  for (const line of input.log) {
    if (isFifthSeatStatus(line.kind)) logged.add(line.seatId)
  }

  const holders: Array<{ profileId: string; status: FifthSeatStatus }> = []
  const classOf = new Map<string, PersonClass | null>()
  const byInviter = new Map<string, number>()
  let noLink = 0
  let unlogged = 0
  for (const seat of input.seats) {
    const status = held.get(seat.id)
    if (!status) {
      // A time that cannot be read is not "later", so that seat is counted too and the gap still shows.
      const madeLater = Date.parse(seat.reservedAt) >= end.getTime()
      if (!logged.has(seat.id) && !madeLater) unlogged += 1
      continue
    }
    holders.push({ profileId: seat.profileId, status })
    classOf.set(seat.profileId, seat.personClass)
    if (!countsTowardTest(seat.personClass)) continue
    if (seat.invitedBy) byInviter.set(seat.invitedBy, (byInviter.get(seat.invitedBy) ?? 0) + 1)
    else noLink += 1
  }

  // Most seats first, then by id, so the same seats always come out in the same order.
  const inviters = [...byInviter]
    .map(([inviterId, seats]) => ({ inviterId, seats }))
    .sort((a, b) => b.seats - a.seats || (a.inviterId < b.inviterId ? -1 : a.inviterId > b.inviterId ? 1 : 0))

  return {
    day: input.day,
    tally: tallySeats(holders, (profileId) => classOf.get(profileId)),
    inviters,
    noLink,
    unlogged,
    signInsRead: input.signInsRead,
  }
}

// ── Frozen reads ─────────────────────────────────────────────────────────────────────────────────────

/** A read as it was frozen: the numbers, when, and by which staff member. */
export interface FrozenRead extends ReadNumbers {
  /** When it was frozen, as an ISO time. */
  frozenAt: string
  /** The staff member who froze it: a profile id, never a name. */
  frozenBy: string
}

/** What is saved: the frozen reads by cut-off day. */
export interface SavedReads {
  reads: ReadonlyMap<string, FrozenRead>
  /**
   * True when saved text was there and some of it could not be read. What could not be read counts as
   * nothing saved, and nothing new is saved on top of it: a save writes the whole text, so it would write
   * over a frozen read this code cannot see.
   */
  damaged: boolean
}

/** The shape of the saved text: `{ version, reads: { 'YYYY-MM-DD': FrozenRead } }`. */
const SAVED_VERSION = 1

const count = z.number().int().min(0)
// Unknown keys are dropped on the way in and on the way out, so a name or an address can never ride along.
const frozenReadSchema: z.ZodType<FrozenRead> = z.object({
  tally: z.object({ real: count, staff: count, test: count, system: count, unconfirmed: count, unknown: count }),
  inviters: z.array(z.object({ inviterId: z.string().min(1), seats: count })),
  noLink: count,
  unlogged: count,
  frozenAt: z.string().refine((value) => Number.isFinite(Date.parse(value)), 'Not a time'),
  frozenBy: z.string().min(1),
})

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Read the saved text. Tolerant on purpose: text that is missing, broken, or in a shape this code does
 * not know reads as nothing saved and never throws, so a bad row cannot take the Console page down.
 * `damaged` says when that happened to text that was really there.
 */
export function parseSavedReads(text: string | null | undefined): SavedReads {
  const reads = new Map<string, FrozenRead>()
  if (typeof text !== 'string' || text.trim() === '') return { reads, damaged: false }
  let saved: unknown
  try {
    saved = JSON.parse(text)
  } catch {
    return { reads, damaged: true }
  }
  if (!isRecord(saved) || saved.version !== SAVED_VERSION || !isRecord(saved.reads)) return { reads, damaged: true }
  let damaged = false
  for (const [day, value] of Object.entries(saved.reads)) {
    const parsed = isDay(day) ? frozenReadSchema.safeParse(value) : null
    if (parsed?.success) reads.set(day, parsed.data)
    else damaged = true
  }
  return { reads, damaged }
}

/** The text to save for a set of frozen reads. Days go in order, so the same reads always make the same text. */
export function serializeSavedReads(reads: ReadonlyMap<string, FrozenRead>): string {
  const days = [...reads.keys()].sort()
  return JSON.stringify({ version: SAVED_VERSION, reads: Object.fromEntries(days.map((day) => [day, frozenReadSchema.parse(reads.get(day))])) })
}

// ── Freezing ─────────────────────────────────────────────────────────────────────────────────────────

/**
 * Why a read cannot be frozen right now:
 *   not_ended         the day is still running in Pacific time, so the count is not final;
 *   sign_ins_unread   test and unconfirmed accounts may be sitting inside the real number;
 *   saved_unreadable  part of what is already saved could not be read, and a save would write over it.
 */
export type FreezeRefusal = 'not_ended' | 'sign_ins_unread' | 'saved_unreadable'

/** May this read be frozen now? One rule, read by the Console block (to offer the button) and by the freeze itself. */
export function freezeRefusal(input: { read: SeatRead; now: Date; saved: SavedReads }): FreezeRefusal | null {
  if (!dayHasEnded(input.read.day, input.now)) return 'not_ended'
  if (!input.read.signInsRead) return 'sign_ins_unread'
  if (input.saved.damaged) return 'saved_unreadable'
  return null
}

type FreezeOutcome =
  /** `reads` is everything to save: the reads that were there, untouched, and the new one. */
  | { status: 'frozen'; reads: Map<string, FrozenRead> }
  | { status: 'already_frozen' }
  | { status: 'refused'; reason: FreezeRefusal }

/**
 * Freeze `read`, or say why not. The first freeze wins: a day that already has a frozen read is never
 * written again, whoever asks and whatever the numbers are now. `by` is the staff member's profile id,
 * which the caller takes from the session.
 */
export function freezeRead(input: { saved: SavedReads; read: SeatRead; now: Date; by: string }): FreezeOutcome {
  const { saved, read } = input
  if (saved.reads.has(read.day)) return { status: 'already_frozen' }
  const reason = freezeRefusal(input)
  if (reason) return { status: 'refused', reason }
  const frozen = frozenReadSchema.parse({
    tally: read.tally,
    inviters: read.inviters,
    noLink: read.noLink,
    unlogged: read.unlogged,
    frozenAt: input.now.toISOString(),
    frozenBy: input.by,
  })
  return { status: 'frozen', reads: new Map<string, FrozenRead>([...saved.reads, [read.day, frozen]]) }
}
