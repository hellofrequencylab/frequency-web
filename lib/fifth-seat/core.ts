// THE FIFTH SEAT, ITS RULES (LIVE-4599). Pure: no database, no session, no clock. Everything that decides
// something about a seat lives here, so the page, the Console and the tests read one rule each.
//
// A reservation holds a place in line and takes no money. `paid` and `refunded` exist so the paid phase adds
// to this file and replaces nothing; no code path writes them today.
//
// Four rules the rest of the feature leans on:
//   1. One seat per person. The table holds it with a unique holder; `canReserve` says what a second ask means.
//   2. The inviter is written once, when the seat is first made, and is never the holder (`resolveInviter`).
//   3. Only a confirmed, real person counts toward a test (`countsTowardTest`). Staff, test accounts, system
//      accounts and accounts that never confirmed an address are shown beside the count, never inside it.
//   4. While reservations are closed the page answers to staff, to a person a staff member invited, and to
//      a person who has a seat on record, held or let go (`pageAccess`). Everyone else gets a 404.

import type { PersonClass } from '@/lib/metrics/core'

export const FIFTH_SEAT_STATUSES = ['reserved', 'released', 'paid', 'refunded'] as const
export type FifthSeatStatus = (typeof FIFTH_SEAT_STATUSES)[number]

/** What the seat log records. `claimed` and `exported` belong to the paid phase, like `paid` and `refunded`. */
const FIFTH_SEAT_EVENT_KINDS = ['reserved', 'released', 'paid', 'refunded', 'claimed', 'exported'] as const
export type FifthSeatEventKind = (typeof FIFTH_SEAT_EVENT_KINDS)[number]

/** The page's own path. The route, the personal links and the return from joining all read it from here. */
export const FIFTH_SEAT_PATH = '/fifth-seat'

/** The Reserve test: this many reservations from real people by the read date. */
export const RESERVE_TEST_TARGET = 300
/** The page shows no count until this many real people hold a reservation. */
export const COUNTER_FLOOR = 50

export function isFifthSeatStatus(value: unknown): value is FifthSeatStatus {
  return typeof value === 'string' && (FIFTH_SEAT_STATUSES as readonly string[]).includes(value)
}

export function isFifthSeatEventKind(value: unknown): value is FifthSeatEventKind {
  return typeof value === 'string' && (FIFTH_SEAT_EVENT_KINDS as readonly string[]).includes(value)
}

/** A person as a page may show them: what their own profile shows, and nothing else. No id, no email. */
export interface SeatPersonCard {
  name: string
  handle: string
  avatarUrl: string | null
}

// ── Status ───────────────────────────────────────────────────────────────────────────────────────────

/** Which status may follow which. A refunded seat has no next step until the paid phase gives it one. */
const NEXT_STATUS: Readonly<Record<FifthSeatStatus, readonly FifthSeatStatus[]>> = {
  reserved: ['released', 'paid'],
  released: ['reserved'],
  paid: ['refunded'],
  refunded: [],
}

export function canMoveSeat(from: FifthSeatStatus, to: FifthSeatStatus): boolean {
  return NEXT_STATUS[from].includes(to)
}

/** Does a seat in this status hold a place in line? A released or refunded seat does not. */
export function holdsSeat(status: FifthSeatStatus): boolean {
  return status === 'reserved' || status === 'paid'
}

// ── Who may reserve ──────────────────────────────────────────────────────────────────────────────────

type ReserveVerdict =
  /** No seat yet: make one. */
  | { ok: true; mode: 'new' }
  /** They let their seat go earlier: the same row comes back, with the inviter it already had. */
  | { ok: true; mode: 'again' }
  | { ok: false; reason: 'signed_out' | 'already_holds' | 'refunded' }

/**
 * May this person reserve? `existing` is the status of the seat they already have, or null.
 *
 * `already_holds` is not an error to show anyone: asking twice changes nothing and sends nothing, and the
 * caller answers with the seat they have.
 */
export function canReserve(input: { viewerId: string | null; existing: FifthSeatStatus | null }): ReserveVerdict {
  if (!input.viewerId) return { ok: false, reason: 'signed_out' }
  if (input.existing === null) return { ok: true, mode: 'new' }
  if (holdsSeat(input.existing)) return { ok: false, reason: 'already_holds' }
  if (canMoveSeat(input.existing, 'reserved')) return { ok: true, mode: 'again' }
  return { ok: false, reason: 'refunded' }
}

// ── The inviter ──────────────────────────────────────────────────────────────────────────────────────

/**
 * Who goes in `invited_by`. The first link wins: the inviter is decided when the seat is first made and is
 * never rewritten, so a seat that already exists keeps what it has (a person, or nobody) whatever link the
 * holder opens later. A person is never their own inviter.
 */
export function resolveInviter(input: {
  viewerId: string
  /** The seat the viewer already has, if any. `invitedBy` is what that row stores. */
  seat: { invitedBy: string | null } | null
  /** The holder of the link the viewer arrived on, or null. */
  offered: string | null
}): string | null {
  if (input.seat) return input.seat.invitedBy === input.viewerId ? null : input.seat.invitedBy
  if (!input.offered || input.offered === input.viewerId) return null
  return input.offered
}

// ── Who sees the page ────────────────────────────────────────────────────────────────────────────────

type PageAccess = 'open' | 'closed'

/**
 * Does the page answer this request? `closed` means a 404, the same one a page that does not exist gives.
 * With the switch off it opens for staff, for anyone arriving on a staff member's link (how the first ten
 * people reserve while it is closed), and for a person who has a seat on record.
 *
 * A seat on record is a seat in ANY status. A person can only have one because the page once answered
 * them, so answering them again shows them nothing new, and it is what lets someone who let their seat go
 * while the page is closed come back and take it again. Without it, the tap that lets a seat go would end
 * on a 404 with no way back.
 */
export function pageAccess(input: {
  /** FIFTH_SEAT_RESERVE_OPEN. */
  open: boolean
  viewerIsStaff: boolean
  inviterIsStaff: boolean
  /** The viewer has a seat row, whatever its status. */
  viewerHasSeat: boolean
}): PageAccess {
  return input.open || input.viewerIsStaff || input.inviterIsStaff || input.viewerHasSeat ? 'open' : 'closed'
}

/** Does this person's own link open the page for someone else right now? Staff links work while it is closed. */
export function inviteLinkIsLive(input: { open: boolean; holderIsStaff: boolean }): boolean {
  return input.open || input.holderIsStaff
}

// ── Who counts ───────────────────────────────────────────────────────────────────────────────────────

/** Only a confirmed, real person counts toward a test. An account we could not classify does not. */
export function countsTowardTest(personClass: PersonClass | null | undefined): boolean {
  return personClass === 'real'
}

export interface SeatTally {
  real: number
  staff: number
  test: number
  system: number
  unconfirmed: number
  /** A holder with no class on record. Shown, never counted. */
  unknown: number
}

/** Count the seats that hold a place in line, by who holds them. `real` is the number a test reads. */
export function tallySeats(
  seats: ReadonlyArray<{ profileId: string; status: FifthSeatStatus }>,
  classOf: (profileId: string) => PersonClass | null | undefined,
): SeatTally {
  const tally: SeatTally = { real: 0, staff: 0, test: 0, system: 0, unconfirmed: 0, unknown: 0 }
  for (const seat of seats) {
    if (!holdsSeat(seat.status)) continue
    const personClass = classOf(seat.profileId)
    if (personClass) tally[personClass] += 1
    else tally.unknown += 1
  }
  return tally
}
