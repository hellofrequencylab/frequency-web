import { resolveZone, zoneOffsetMinutes } from '@/lib/time/zone'
import type { CalendarEvent } from './item'

// BOOKED SESSIONS ON THE SPACE CALENDAR (BOOK-011). One adapter: a row of space_bookings to a
// CalendarEvent on the private layer, so the calendar a team plans its week on shows who is coming in.
// Team only, read only: a session is moved or cancelled from the Bookings list, where the booker is told.
// The grid does not special-case them. Pure: the read lives in ./bookings-store.ts.

export interface CalendarBooking {
  id: string
  /** True instants (UTC ISO), as space_bookings stores them. */
  startsAt: string
  endsAt: string
  /** The member's name, or the name a guest gave. */
  who: string
  serviceName: string | null
  note: string | null
  /** A website guest's hold that still waits on their confirmation click. */
  awaiting: boolean
  noShow: boolean
  /** BOOK-024: the session's own meeting link (Zoom), when it has one. */
  meetingUrl?: string | null
}

/** A true instant as the wall clock in `zone`, kept as UTC parts: the form every calendar item is stored in. */
export function wallClockIn(instantIso: string, zone: string): string | null {
  const ms = Date.parse(instantIso)
  if (Number.isNaN(ms)) return null
  return new Date(ms + zoneOffsetMinutes(new Date(ms), zone) * 60000).toISOString().slice(0, 19)
}

export function bookingToCalendarItem(booking: CalendarBooking, timeZone: string | null | undefined): CalendarEvent | null {
  const zone = resolveZone(timeZone)
  const start = wallClockIn(booking.startsAt, zone)
  const end = wallClockIn(booking.endsAt, zone)
  if (!start) return null
  const dayKey = start.slice(0, 10)
  const sameDay = !!end && end.slice(0, 10) === dayKey
  // These are true instants. Never parse a zone-less wall time in the server's local zone.
  // Formatting the original instant also distinguishes the two 1:30s when clocks fall back.
  const clock = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' })
  const full = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, weekday: 'short', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  })
  const begins = new Date(booking.startsAt)
  return {
    slug: `booking-${booking.id}`,
    title: `${booking.serviceName?.trim() || 'Booking'}: ${booking.who.trim() || 'A guest'}`,
    dayKey,
    timeLabel: clock.format(begins),
    endTimeLabel: sameDay ? clock.format(new Date(booking.endsAt)) : null,
    whenLabel: full.format(begins),
    startInstantIso: begins.toISOString(),
    location: null,
    goingCount: 0,
    coverUrl: null,
    statusLabel: booking.noShow ? 'No-show' : booking.awaiting ? 'Waiting on guest' : 'Booking',
    isCancelled: false,
    layer: 'private',
    notes: booking.note?.trim() || null,
  }
}

/** The sessions whose day (in the booking zone) sits in [fromDay, toDay). */
export function bookingsInWindow(
  bookings: readonly CalendarBooking[],
  timeZone: string | null | undefined,
  fromDay: string,
  toDay: string,
): CalendarEvent[] {
  return bookings
    .map((b) => bookingToCalendarItem(b, timeZone))
    .filter((item): item is CalendarEvent => !!item && item.dayKey >= fromDay && item.dayKey < toDay)
}
