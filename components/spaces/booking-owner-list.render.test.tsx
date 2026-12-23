import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { SpaceBooking } from '@/lib/spaces/booking'
import { BookingOwnerList } from './booking-owner-list'

const read = vi.hoisted(() => vi.fn())
vi.mock('@/lib/spaces/booking', () => ({
  listSpaceBookings: read,
  getSpaceBookingTimezone: async () => 'America/Los_Angeles',
}))
vi.mock('@/components/spaces/booking-cancel-button', () => ({
  BookingCancelButton: ({ bookingId }: { bookingId: string }) => <button>Cancel {bookingId}</button>,
}))
vi.mock('@/components/spaces/booking-no-show-button', () => ({
  BookingNoShowButton: ({ bookingId }: { bookingId: string }) => <button>Mark {bookingId}</button>,
}))

function appointment(id: string, startsAt: string, patch: Partial<SpaceBooking> = {}): SpaceBooking {
  return {
    id, spaceId: 's', memberName: id, memberProfileId: 'member', guestEmail: null, startsAt,
    endsAt: new Date(Date.parse(startsAt) + 3600_000).toISOString(),
    answers: [], note: null, awaitingGuestConfirmation: false, serviceName: 'Consult',
    past: false, noShow: false, hostName: null, ...patch,
  }
}
const waiting = appointment('waiting', '2027-01-30T18:30:00Z', {
  awaitingGuestConfirmation: true, memberProfileId: null, guestEmail: 'guest@example.com',
})
const props = { spaceId: 's', calendarSlug: 'studio', calendarTimeZone: 'America/New_York' }

beforeEach(() => {
  read.mockResolvedValue([
    appointment('previous', '2027-01-01T18:00:00Z', { past: true }),
    waiting,
    appointment('next', '2027-02-01T06:00:00Z'),
    appointment('summer', '2027-07-30T18:30:00Z'),
  ])
})

describe('the host booking entry', () => {
  it('leads with a confirmed appointment, keeps holds separate and links the correct team month', async () => {
    const html = renderToStaticMarkup(await BookingOwnerList(props))
    const lead = html.split('<details>')[0]
    expect(lead).toContain('Cancel next')
    expect(lead).not.toContain('guest@example.com')
    expect(lead).toContain('Jan 31, 10:00 PM PST')
    expect(lead).toContain('/spaces/studio/settings/calendar?view=month&amp;y=2027&amp;m=2')
    expect(html).toContain('Jul 30, 11:30 AM PDT')
    expect(html).toContain('/spaces/studio/settings/calendar?view=month&amp;y=2027&amp;m=7')
    expect(html.match(/href="[^"]+settings\/calendar/g)).toHaveLength(2)
    expect(html).toContain('Waiting for confirmation (1)')
    expect(html).not.toContain('Cancel waiting')
    expect(html).toContain('Mark previous')
    expect(read).toHaveBeenCalledWith('s')
  })

  it('does not invent a confirmed booking or a calendar link for a hold', async () => {
    read.mockResolvedValue([waiting])
    const html = renderToStaticMarkup(await BookingOwnerList(props))
    expect(html).toContain('No upcoming confirmed bookings')
    expect(html).not.toContain('settings/calendar')
  })

  it('keeps staff previews read-only and lets the caller withhold the team link', async () => {
    const preview = renderToStaticMarkup(await BookingOwnerList({ ...props, readOnly: true }))
    expect(preview).not.toMatch(/<button|settings\/calendar/)
    const noCalendar = renderToStaticMarkup(await BookingOwnerList({ spaceId: 's' }))
    expect(noCalendar).not.toContain('settings/calendar')
    expect(noCalendar).toContain('Cancel next')
  })
})
