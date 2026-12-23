import { describe, expect, it, vi } from 'vitest'
import { listBookingCalendarItems, listCalendarBookingsForSync } from './bookings-store'

const sessions = vi.hoisted(() => vi.fn(async () => [{
  id: 'next', memberName: 'Sam', startsAt: '2027-02-01T06:00:00Z', endsAt: '2027-02-01T07:00:00Z',
  note: null, serviceName: 'Consult', noShow: false, awaitingGuestConfirmation: false,
}]))
vi.mock('@/lib/spaces/booking', () => ({
  listSpaceBookings: sessions,
  getSpaceBookingTimezone: async () => 'America/Los_Angeles',
  listSpaceBookingsForSync: sessions,
  getSpaceBookingTimezoneForSync: async () => 'America/Los_Angeles',
}))

describe('booking zone and team calendar zone', () => {
  it('projects to the team clock before filtering at the month boundary', async () => {
    const zone = 'America/New_York'
    expect(await listBookingCalendarItems('s', '2027-01-01', '2027-02-01', zone)).toEqual([])
    const rows = await listBookingCalendarItems('s', '2027-02-01', '2027-03-01', zone)
    expect(rows).toMatchObject([{ dayKey: '2027-02-01', timeLabel: '1:00 AM', endTimeLabel: '2:00 AM', layer: 'private' }])
  })
  it('keeps the original booking clock for sync and callers without a team clock', async () => {
    expect(await listCalendarBookingsForSync('s')).toMatchObject({ timeZone: 'America/Los_Angeles' })
    expect(await listBookingCalendarItems('s', '2027-01-01', '2027-02-01')).toMatchObject([{ dayKey: '2027-01-31', timeLabel: '10:00 PM' }])
  })
})

it('distinguishes the repeated hour in the fall without reading the host machine clock', async () => {
  const { bookingToCalendarItem } = await import('./bookings')
  const [row] = (await listCalendarBookingsForSync('s')).bookings
  const label = (startsAt: string) => bookingToCalendarItem({ ...row, startsAt }, 'America/Los_Angeles')?.whenLabel
  expect(label('2027-11-07T08:30:00Z')).toContain('1:30 AM PDT')
  expect(label('2027-11-07T09:30:00Z')).toContain('1:30 AM PST')
})
