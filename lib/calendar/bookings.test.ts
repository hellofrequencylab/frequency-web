import { describe, expect, it } from 'vitest'
import { bookingToCalendarItem, bookingsInWindow, wallClockIn, type CalendarBooking } from './bookings'

const booking = (over: Partial<CalendarBooking> = {}): CalendarBooking => ({
  id: 'b1',
  // 10:00 to 11:00 on Tuesday 12 January 2027 in Los Angeles (UTC-8).
  startsAt: '2027-01-12T18:00:00.000Z',
  endsAt: '2027-01-12T19:00:00.000Z',
  who: 'Jane Doe',
  serviceName: 'Intro call',
  note: null,
  awaiting: false,
  noShow: false,
  ...over,
})

describe('booked sessions on the Space calendar (BOOK-011)', () => {
  it('turns a true instant into the wall clock of the booking zone', () => {
    expect(wallClockIn('2027-01-12T18:00:00.000Z', 'America/Los_Angeles')).toBe('2027-01-12T10:00:00')
    // Summer time: UTC-7.
    expect(wallClockIn('2027-07-12T18:00:00.000Z', 'America/Los_Angeles')).toBe('2027-07-12T11:00:00')
    expect(wallClockIn('not a date', 'UTC')).toBeNull()
  })

  it('puts a session on its local day with its local times, on the private layer', () => {
    const item = bookingToCalendarItem(booking(), 'America/Los_Angeles')
    expect(item).toMatchObject({
      slug: 'booking-b1',
      title: 'Intro call: Jane Doe',
      dayKey: '2027-01-12',
      timeLabel: '10:00 AM',
      endTimeLabel: '11:00 AM',
      startInstantIso: '2027-01-12T18:00:00.000Z',
      layer: 'private',
      statusLabel: 'Booking',
      isCancelled: false,
    })
    expect(item?.entryId).toBeUndefined()
  })

  it('lands a late evening session on the local day, not the UTC day', () => {
    // 9 PM Tuesday in Los Angeles is already Wednesday in UTC.
    const item = bookingToCalendarItem(booking({ startsAt: '2027-01-13T05:00:00.000Z', endsAt: '2027-01-13T06:00:00.000Z' }), 'America/Los_Angeles')
    expect(item?.dayKey).toBe('2027-01-12')
    expect(item?.timeLabel).toBe('9:00 PM')
  })

  it('names a flat booking and a nameless guest plainly, and marks holds and no-shows', () => {
    expect(bookingToCalendarItem(booking({ serviceName: null, who: ' ' }), 'UTC')?.title).toBe('Booking: A guest')
    expect(bookingToCalendarItem(booking({ awaiting: true }), 'UTC')?.statusLabel).toBe('Waiting on guest')
    expect(bookingToCalendarItem(booking({ noShow: true }), 'UTC')?.statusLabel).toBe('No-show')
    expect(bookingToCalendarItem(booking({ note: ' Bring the forms ' }), 'UTC')?.notes).toBe('Bring the forms')
  })

  it('drops a session it cannot date and keeps only the window asked for', () => {
    expect(bookingToCalendarItem(booking({ startsAt: 'nope' }), 'UTC')).toBeNull()
    const list = [booking(), booking({ id: 'b2', startsAt: '2027-02-02T18:00:00.000Z', endsAt: '2027-02-02T19:00:00.000Z' })]
    expect(bookingsInWindow(list, 'America/Los_Angeles', '2027-01-01', '2027-02-01').map((i) => i.slug)).toEqual(['booking-b1'])
    expect(bookingsInWindow(list, 'America/Los_Angeles', '2027-02-02', '2027-02-03').map((i) => i.slug)).toEqual(['booking-b2'])
  })
})
