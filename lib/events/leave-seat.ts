import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/database.types'

// GIVING A SEAT BACK, ONCE. Every member path that leaves a seat ends by promoting the next person
// off the waitlist, so "did THIS call free a seat" has to be answered by the write, not by a read
// taken before it. Two taps, or a phone and a laptop, both read `going`; both updates landed, and
// both promoted. In a full room the capacity trigger stops the second one. In a room whose capacity
// was raised or cleared since people queued, it moved two people for one cancellation.
//
// The write lands only on the row as it was last seen. A miss is read again rather than dropped:
// the other direction of the same race is a waitlisted person who is promoted while they are
// leaving, whose seat really is freed and whose successor would otherwise never be called.

/** The row as the caller last read it. */
interface SeenSeat { status: string; approval_status: string | null }

interface LeaveSeatResult {
  /** True only when this call took an admitted `going` seat out of the room. */
  freed: boolean
  error: { message: string } | null
}

export async function leaveSeat(
  db: SupabaseClient<Database>,
  rsvpId: string,
  seen: SeenSeat,
  patch: { status: 'maybe' | 'not_going' | 'waitlist'; plus_ones?: number },
): Promise<LeaveSeatResult> {
  let at = seen
  for (let attempt = 0; attempt < 3; attempt++) {
    if (at.status === patch.status) return { freed: false, error: null }
    const { data, error } = await db
      .from('event_rsvps')
      .update(patch)
      .eq('id', rsvpId)
      .eq('status', at.status)
      .eq('approval_status', at.approval_status ?? 'none')
      .select('id')
    if (error) return { freed: false, error }
    // A pending request never held a seat (lib/events/capacity.ts), so withdrawing one frees none.
    if (data && data.length > 0) {
      return { freed: at.status === 'going' && at.approval_status !== 'pending', error: null }
    }
    const { data: now, error: readError } = await db
      .from('event_rsvps')
      .select('status, approval_status')
      .eq('id', rsvpId)
      .maybeSingle()
    if (readError) return { freed: false, error: readError }
    if (!now) return { freed: false, error: null }
    at = now as SeenSeat
  }
  return { freed: false, error: { message: 'the RSVP kept changing while it was being withdrawn' } }
}
