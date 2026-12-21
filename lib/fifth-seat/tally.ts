// THE FIFTH SEAT TALLY (LIVE-4603). Pure: no database, no session, and no clock except the `now` a caller
// hands in. Every number the Console page shows (/admin/fifth-seat) is worked out here, so the page holds
// no arithmetic and one test file proves what is counted.
//
// One rule runs through all of it (lib/fifth-seat/core.ts): only a confirmed, real person who holds a place
// in line is counted. Staff, test accounts, system accounts, accounts that never confirmed an address and
// holders with no class on record are shown beside the number, never inside it. A seat that was let go is
// in no number here except "let go".
//
// Staff eyes only. The by-inviter list orders people by how many reserved through their link, which
// nothing a member can open may ever do.

import { addDays } from '@/lib/metrics/core'
import { HOME_TZ } from '@/lib/time/home-zone'
import { dayInZone } from '@/lib/time/zone'
import { RESERVE_TEST_TARGET, countsTowardTest, holdsSeat, tallySeats, type SeatTally } from './core'
import type { ClassedSeat, SeatEventCount } from './reservations'

/**
 * The by-day table lists every day, quiet ones included, while it stays this short. Past that it would be
 * mostly zeros, so only the days with a reservation are listed and the page says so.
 */
export const MAX_FILLED_DAYS = 90

interface DayCount {
  /** The Pacific calendar day, YYYY-MM-DD. */
  day: string
  /** Counted reservations made on this day that still hold a place. */
  reserved: number
  /** The running total through this day. On the last day it is the number that counts. */
  total: number
}

interface InviterCount {
  /** The person whose link they arrived on. Null is the one row for people who arrived on no link. */
  inviterId: string | null
  /** Counted reservations that came through this link. */
  seats: number
}

export interface FifthSeatTally {
  /** Seats that hold a place in line, by who holds them (`tallySeats`). */
  byClass: SeatTally
  /** The number that counts: confirmed, real people who hold a place. The same value as `byClass.real`. */
  real: number
  /** Everyone else who holds a place: staff, test, system, unconfirmed and unknown. Shown, never added in. */
  beside: number
  /** Every seat that holds a place, counted or not. What the `reserved` and `paid` rows of the table add up to. */
  held: number
  progress: {
    target: number
    /** A whole percent, rounded down, so it reads 100 only once the line is reached. */
    percent: number
    remaining: number
    met: boolean
  }
  /** Counted reservations by the Pacific day they were made, oldest first. Empty when nothing is counted. */
  byDay: DayCount[]
  /** True when `byDay` lists every day from the first reservation through today, zeros included. */
  everyDayListed: boolean
  /** Counted reservations by whose link they came on, largest first. Always holds the one "no link" row. */
  byInviter: InviterCount[]
  /**
   * The people whose link brought at least one counted reservation: how many they are, and the middle
   * value of reservations per link among them. `middle` is null when nobody's link has brought one.
   */
  inviters: { count: number; middle: number | null }
  /** Seats that were let go (status `released`). `real` is the part given back by confirmed, real people. */
  letGo: { all: number; real: number }
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

/**
 * The Pacific calendar day a seat was reserved on. A time that cannot be read would land on no day and
 * leave the table one short without saying so, so it stops the read instead: the Console shows its error
 * page rather than a count that is quietly wrong.
 */
function reservedDay(seat: ClassedSeat): string {
  const day = dayInZone(new Date(seat.reservedAt), HOME_TZ)
  if (!ISO_DAY.test(day)) throw new Error(`fifth seat ${seat.id} has a reserved time that cannot be read`)
  return day
}

/** Plain text order, the same on every machine, for the last step of a tie. */
function byText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function middleOf(values: readonly number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

/**
 * Everything the Console page shows about the seats. `now` only decides which Pacific day is today, so
 * the by-day table can run through it.
 */
export function tallyFifthSeats(seats: readonly ClassedSeat[], now: Date): FifthSeatTally {
  const classOf = new Map(seats.map((seat) => [seat.profileId, seat.personClass]))
  const byClass = tallySeats(seats, (profileId) => classOf.get(profileId))
  const beside = byClass.staff + byClass.test + byClass.system + byClass.unconfirmed + byClass.unknown
  // The seats behind the number. By day and by inviter are two ways of cutting these same seats, so each
  // adds up to `byClass.real`.
  const counted = seats.filter((seat) => holdsSeat(seat.status) && countsTowardTest(seat.personClass))

  const perDay = new Map<string, number>()
  for (const seat of counted) {
    const day = reservedDay(seat)
    perDay.set(day, (perDay.get(day) ?? 0) + 1)
  }
  const reservedDays = [...perDay.keys()].sort()
  const filled: string[] = []
  if (reservedDays.length > 0) {
    const today = dayInZone(now, HOME_TZ)
    const last = reservedDays[reservedDays.length - 1]
    const end = today > last ? today : last
    for (let day = reservedDays[0]; day <= end && filled.length <= MAX_FILLED_DAYS; day = addDays(day, 1)) filled.push(day)
  }
  const everyDayListed = filled.length <= MAX_FILLED_DAYS
  let total = 0
  const byDay = (everyDayListed ? filled : reservedDays).map((day) => {
    const reserved = perDay.get(day) ?? 0
    total += reserved
    return { day, reserved, total }
  })

  // `first` is when the earliest counted seat on a link was reserved. It settles a tie the same way
  // whatever order the seats arrive in: the link that brought someone first goes first.
  const perLink = new Map<string, { seats: number; first: number }>()
  let noLink = 0
  for (const seat of counted) {
    if (seat.invitedBy === null) {
      noLink += 1
      continue
    }
    const at = Date.parse(seat.reservedAt)
    const link = perLink.get(seat.invitedBy)
    if (link) {
      link.seats += 1
      link.first = Math.min(link.first, at)
    } else {
      perLink.set(seat.invitedBy, { seats: 1, first: at })
    }
  }
  const links = [...perLink.entries()].map(([inviterId, link]) => ({ inviterId, ...link }))
  const rows: Array<{ inviterId: string | null; seats: number; first: number }> = [...links, { inviterId: null, seats: noLink, first: Infinity }]
  rows.sort(
    (a, b) =>
      b.seats - a.seats ||
      // On a tie a person goes before the "no link" row, then the earlier first reservation, then the id.
      Number(a.inviterId === null) - Number(b.inviterId === null) ||
      a.first - b.first ||
      byText(a.inviterId ?? '', b.inviterId ?? ''),
  )

  const released = seats.filter((seat) => seat.status === 'released')

  return {
    byClass,
    real: byClass.real,
    beside,
    held: byClass.real + beside,
    progress: {
      target: RESERVE_TEST_TARGET,
      percent: byClass.real >= RESERVE_TEST_TARGET ? 100 : Math.floor((byClass.real / RESERVE_TEST_TARGET) * 100),
      remaining: Math.max(0, RESERVE_TEST_TARGET - byClass.real),
      met: byClass.real >= RESERVE_TEST_TARGET,
    },
    byDay,
    everyDayListed,
    byInviter: rows.map(({ inviterId, seats: count }) => ({ inviterId, seats: count })),
    inviters: { count: links.length, middle: middleOf(links.map((link) => link.seats)) },
    letGo: { all: released.length, real: released.filter((seat) => countsTowardTest(seat.personClass)).length },
  }
}

/** The newest seats first, whatever their status, and how many older ones were left off the list. */
export function recentSeats(seats: readonly ClassedSeat[], limit: number): { shown: ClassedSeat[]; notShown: number } {
  const newestFirst = [...seats].sort((a, b) => Date.parse(b.reservedAt) - Date.parse(a.reservedAt) || byText(b.id, a.id))
  const shown = newestFirst.slice(0, Math.max(0, limit))
  return { shown, notShown: seats.length - shown.length }
}

/** The two events the "started and finished" numbers read (lib/analytics/events.ts). */
export const RESERVE_STARTED_EVENT = 'fifthseat.reserve_started'
export const RESERVED_EVENT = 'fifthseat.reserved'

export interface StartedAndFinished {
  /**
   * Every recorded press of Reserve. In practice these are signed-in presses: a signed-out visitor's
   * Reserve is a plain link into joining (it must work for a whole room on one connection, with no
   * limit by address), so that tap never reaches the server and is never recorded. The one exception
   * is a person whose session ended between loading the page and pressing.
   */
  presses: number
  /** How many different signed-in people pressed it. */
  peoplePressed: number
  /** How many different people had a reservation saved. */
  peopleReserved: number
  /** How many times a reservation was saved. More than `peopleReserved` when someone let go and came back. */
  reservationsSaved: number
}

/**
 * What `countSeatEvents` says about starting and finishing. An event that was never recorded in the
 * window is absent from the map and reads as zero, which is a true zero: a failed read throws before here.
 * These are counts from the activity log, not from the seats, and no class is taken out of them.
 */
export function startedAndFinished(counts: ReadonlyMap<string, SeatEventCount>): StartedAndFinished {
  const started = counts.get(RESERVE_STARTED_EVENT)
  const reserved = counts.get(RESERVED_EVENT)
  return {
    presses: started?.events ?? 0,
    peoplePressed: started?.people ?? 0,
    peopleReserved: reserved?.people ?? 0,
    reservationsSaved: reserved?.events ?? 0,
  }
}
