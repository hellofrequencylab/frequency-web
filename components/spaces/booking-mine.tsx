import { listMyBookings, getSpaceBookingTimezone } from '@/lib/spaces/booking'
import { BookingRefundHistory } from './booking-refund-history'
import { BookingMineList } from '@/components/spaces/booking-mine-list'

// MEMBER'S OWN BOOKINGS (server, P3, ADR-605). Self-fetching: the current member's upcoming confirmed
// bookings with this Space, above the picker. Renders nothing when the member has none, so it never
// clutters a first-time booker's view. Cancel / reschedule live in the client list.

export async function BookingMine({ spaceId, slug, services }: { spaceId: string; slug?: string; services?: { id: string; name: string }[] }) {
  const bookings = await listMyBookings(spaceId)
  const history = <BookingRefundHistory spaceId={spaceId} slug={slug} services={services} />
  if (bookings.length === 0) return history
  const timezone = await getSpaceBookingTimezone(spaceId)

  return (
    <div className="mb-6 space-y-2">
      {history}
      <h3 className="text-body-sm font-bold tracking-tight text-text">Your upcoming bookings</h3>
      <BookingMineList spaceId={spaceId} bookings={bookings} timezone={timezone} />
    </div>
  )
}
