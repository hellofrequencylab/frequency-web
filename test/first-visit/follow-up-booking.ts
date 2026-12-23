import type { cancelBooking, createBooking } from '@/lib/spaces/booking-actions'

// THE PATH A BOUNDARY. The follow-up booking belongs to Path A. This file holds the agreed shape and
// the agreed rules, and nothing here implements a booking.
//
// The import is type only, so the shape is always the real one:
//   createBooking(spaceId, startsAtISO, note?, serviceTypeId?, answers?, bookerTimeZone?, hostId?)
//   cancelBooking(bookingId, reason?)

export interface FollowUpBooking {
  createBooking: typeof createBooking
  cancelBooking: typeof cancelBooking
}

/** PENDING. Null until the merged branch supplies the real functions. */
export const followUpBooking: FollowUpBooking | null = null

/** How a test sees the result. createBooking returns no id, so the rows are read back. */
export interface BookingView {
  /** What opening the service page reads. Must write nothing. */
  openService(): Promise<unknown>
  /** Live booking ids for this member and slot. */
  bookingIds(): Promise<string[]>
  /** Calendar layers holding an entry for the booking. */
  calendarLayers(bookingId: string): Promise<string[]>
  /** Timeline activities, by idempotency key, with the stored QR referral. */
  activities(): Promise<{ key: string; referral: unknown }[]>
}

/**
 * The agreed rules, as one check to run against any implementation. `referral` is what the server
 * should have read from the first-touch cookie: null when it is missing, expired, unreadable,
 * without consent, or from another Space. Throws on the first broken rule.
 */
export async function checkFollowUpAgreement(
  booking: FollowUpBooking,
  view: BookingView,
  slot: { spaceId: string; startsAt: string; timeZone: string; referral: unknown },
): Promise<string> {
  const must = (rule: string, holds: boolean) => {
    if (!holds) throw new Error(`follow-up booking agreement broken: ${rule}`)
  }
  await view.openService()
  await view.openService()
  must('opening a service twice books nothing', (await view.bookingIds()).length === 0)

  const confirm = () => booking.createBooking(slot.spaceId, slot.startsAt, undefined, null, null, slot.timeZone, null)
  const answers = await Promise.all([confirm(), confirm()])
  must('one confirmation is accepted', answers.some((a) => 'data' in a))
  const ids = await view.bookingIds()
  must('two confirmations of one slot give one booking', ids.length === 1)
  const id = ids[0]!
  must('the booking has one private Calendar entry', (await view.calendarLayers(id)).join() === 'private')
  const mine = (await view.activities()).filter((a) => a.key === `booking:${id}`)
  must('the booking has one timeline activity', mine.length === 1)
  must('the QR source is the one read on the server, or null', JSON.stringify(mine[0]!.referral ?? null) === JSON.stringify(slot.referral))
  return id
}
