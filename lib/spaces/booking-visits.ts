import 'server-only'
import { getMyProfileId } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'

export type BookingVisit = { eventId: string; label: string }
type VisitRow = { event_id: string; title: string; event_day: string }

/** No seat or attendee identifiers go to the client. The visit is optional, so a failed
 * read leaves ordinary booking available. Confirmation checks the seat again under lock. */
export async function myBookingVisits(spaceId: string): Promise<BookingVisit[]> {
  try {
    const member = await getMyProfileId()
    if (!spaceId || !member) return []
    const db = createAdminClient() as unknown as {
      rpc: (name: 'booking_visit_choices', args: {p_space: string; p_member: string}) =>
        Promise<{ data: VisitRow[] | null; error: unknown }>
    }
    const { data, error } = await db.rpc('booking_visit_choices', { p_space: spaceId, p_member: member })
    if (error || !data) return []
    // event_day is the venue-local calendar date, not a UTC booking instant.
    const format = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' })
    return data.map(row => ({ eventId: row.event_id, label: row.title + ' · ' + format.format(new Date(row.event_day + 'T00:00:00Z')) }))
  } catch {
    return []
  }
}
