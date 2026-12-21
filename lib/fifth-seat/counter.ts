import 'server-only'

// THE COUNTER AND WHO SAT NEXT TO YOU (LIVE-4605).
//
// The page shows a count of reserved seats once COUNTER_FLOOR real people have reserved, and nothing before
// that. Each holder also sees the people who reserved through their own link, as those profiles show them.
//
// authz-delegated: server-only, and every read goes through lib/fifth-seat/reservations.ts. `publicSeatCount`
// takes nothing from anyone and answers one number, the same for every visitor. `satNextTo` trusts its caller
// for the id: the reserve flow passes the signed-in holder's own profile id from the session, and no action
// exports this function, so an id from a browser never reaches it.
//
// Neither answer ranks anyone. The count says how many people hold a place in line, and the list records who
// sat next to whom. No target, no score, no comparison.

import { COUNTER_FLOOR, holdsSeat, tallySeats, type SeatPersonCard } from './core'
import { listClassedSeats, listSeatsInvitedBy, loadSeatPeople, seatPersonCard } from './reservations'

export interface SatNextTo {
  /** People who reserved through this holder's link and still hold a seat, first in line first. */
  people: SeatPersonCard[]
  /** How many more did the same but keep their profile out of the directory: counted, never named. */
  unnamed: number
}

/** The number the page may show for this many real reservations: null below the floor. */
export function counterValue(realCount: number): number | null {
  // Anything that is not a count of people (a fraction, a negative, not a number at all) shows nothing
  // rather than a wrong number.
  if (!Number.isInteger(realCount) || realCount < COUNTER_FLOOR) return null
  return realCount
}

// ── The public count ─────────────────────────────────────────────────────────────────────────────────
// listClassedSeats reads every profile and every sign-in record, and this runs for every view of a public
// page. So the answer is kept in this server instance's memory for a few minutes and read again after that,
// the way lib/ops/money.ts and lib/discover.ts keep a slow read. Each instance keeps its own, so two of them
// can differ for those few minutes. A seat made or let go on an instance makes that instance read again at
// once (forgetPublicSeatCount). What is kept is the one value the page may show, a number at or above the
// floor or null: never a seat, a class or a person.

/** How long a count that was read well is shown before it is read again. */
const COUNT_KEPT_MS = 5 * 60_000
/** How long "no count" stands after a read that failed. Short, so the counter comes back soon, and long
 *  enough that an outage is not met with the heavy read on every page view. */
const FAILED_READ_KEPT_MS = 30_000

let kept: { value: number | null; until: number } | null = null
/** Goes up each time a seat is made or let go on this instance. A read that started before the change
 *  compares it afterwards, so an answer from before the change is never kept. */
let seatChanges = 0

/** The count for the public page: real people only, null below the floor. */
export async function publicSeatCount(): Promise<number | null> {
  if (kept && Date.now() < kept.until) return kept.value
  const changesAtStart = seatChanges
  const read = await readPublicSeatCount()
  // A seat changed while this read was out. Show what was read and keep nothing, so the next view reads again.
  if (changesAtStart === seatChanges) {
    kept = { value: read.value, until: Date.now() + (read.ok ? COUNT_KEPT_MS : FAILED_READ_KEPT_MS) }
  }
  return read.value
}

/**
 * Drop the kept count, so the next view on this server instance reads it again. The reserve flow calls this
 * when a seat is made or let go, because the person who just reserved saw the old number a moment ago and
 * should now see one that includes them. Only this instance forgets: another one catches up when its own few
 * minutes run out. It costs one more read per change, and the buttons that lead here are limited per person.
 */
export function forgetPublicSeatCount(): void {
  seatChanges += 1
  kept = null
}

/** One read of the count. It never throws: the counter is an extra, and the page loads without it. */
async function readPublicSeatCount(): Promise<{ value: number | null; ok: boolean }> {
  try {
    const { seats, signInsRead } = await listClassedSeats()
    // Without the sign-in records, test and unconfirmed accounts read as real. Show nothing rather than a
    // number that might be wrong.
    if (!signInsRead) {
      console.error('[fifth-seat] public count hidden: the sign-in records could not be read')
      return { value: null, ok: false }
    }
    const classOf = new Map(seats.map((seat) => [seat.profileId, seat.personClass]))
    return { value: counterValue(tallySeats(seats, (profileId) => classOf.get(profileId)).real), ok: true }
  } catch (error) {
    console.error('[fifth-seat] public count unavailable', error instanceof Error ? error.message : error)
    return { value: null, ok: false }
  }
}

// ── Who sat next to you ──────────────────────────────────────────────────────────────────────────────

/** Who reserved through this person's own link. */
export async function satNextTo(profileId: string): Promise<SatNextTo> {
  const seats = (await listSeatsInvitedBy(profileId)).filter((seat) => holdsSeat(seat.status))
  const holders = await loadSeatPeople(seats.map((seat) => seat.profileId))
  const people: SeatPersonCard[] = []
  let unnamed = 0
  for (const seat of seats) {
    const person = holders.get(seat.profileId)
    // A suspended account, or one that is gone, is neither named nor counted.
    if (!person || person.suspended) continue
    // A person who keeps their profile out of the directory is counted and never named.
    if (person.listed) people.push(seatPersonCard(person))
    else unnamed += 1
  }
  return { people, unnamed }
}
