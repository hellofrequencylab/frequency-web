import 'server-only'
import { getSpaceBookingTimezone, listSpaceBookings } from '@/lib/spaces/booking'
import { bookingsInWindow, type CalendarBooking } from './bookings'
import type { CalendarEvent } from './item'

// BOOKED SESSIONS IO (BOOK-011). The Space's space_bookings rows, read through listSpaceBookings: the
// owner's own Bookings list reader, which answers only a caller who may edit the Space (and is empty for
// anyone else), so the calendar can never show a session to someone the Bookings list would not.
// It covers the last 30 days and everything upcoming. The mapping stays in ./bookings.ts.

/** The Space's sessions as the reader hands them over, in the shape the calendar and the sync both take. */
export async function listCalendarBookings(spaceId: string): Promise<{ bookings: CalendarBooking[]; timeZone: string }> {
  try {
    const [rows, timeZone] = await Promise.all([listSpaceBookings(spaceId), getSpaceBookingTimezone(spaceId)])
    return {
      timeZone,
      bookings: rows.map((r) => ({
        id: r.id,
        startsAt: r.startsAt,
        endsAt: r.endsAt,
        who: r.memberName,
        serviceName: r.serviceName,
        note: r.note,
        awaiting: r.awaitingGuestConfirmation,
        noShow: r.noShow,
      })),
    }
  } catch {
    // The calendar still paints; it just has no sessions on it this load.
    return { bookings: [], timeZone: 'UTC' }
  }
}

/** Booked sessions whose day sits in [fromDay, toDay), as calendar items. Team calendar only. */
export async function listBookingCalendarItems(spaceId: string, fromDay: string, toDay: string): Promise<CalendarEvent[]> {
  const { bookings, timeZone } = await listCalendarBookings(spaceId)
  return bookingsInWindow(bookings, timeZone, fromDay, toDay)
}
