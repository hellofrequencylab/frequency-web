import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { WALKTHROUGH_SERVICE_IDS } from '@/lib/events/creator-call'
import { type DealsPace, foundingSince } from './deals-pace-core'

// THE DEALS PACE LINE, THE READS (LIVE-2722). Counts only, for Frequency's own Projects page.
// authz-delegated: the only caller is the Projects page, which renders it for the root Space's team
// after its own manage gate. Nothing here takes an id from a person.

type Rows = { data: Record<string, unknown>[] | null; count?: number | null }
type Q = {
  eq: (k: string, v: string) => Q
  in: (k: string, v: string[]) => Q
  gte: (k: string, v: string) => Q
  like: (k: string, v: string) => Q
  not: (k: string, op: string, v: null) => Q
  then: Promise<Rows>['then']
}
type Loose = { from: (t: string) => { select: (c: string, o?: { count: 'exact'; head: true }) => Q } }

/** Calls booked and held in the last 7 days, and the Founding Years paid since Dec 1. Zeros on a miss. */
export async function loadDealsPace(rootSpaceId: string, now = new Date()): Promise<DealsPace> {
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString()
  const db = createAdminClient() as unknown as Loose
  try {
    const [booked, held, founding] = await Promise.all([
      db
        .from('space_bookings')
        .select('id', { count: 'exact', head: true })
        // Every walkthrough length counts as a creator call: CREATOR_CALL_SERVICE_ID and the 30/90 minute ones (BOOK-033).
        .in('service_type_id', [...WALKTHROUGH_SERVICE_IDS])
        .gte('created_at', weekAgo),
      // One "Send ... the Founding Year link" to-do is left per held call (LIVE-2692).
      db
        .from('crm_tasks')
        .select('id', { count: 'exact', head: true })
        .eq('space_id', rootSpaceId)
        .like('title', 'Send % the Founding Year link')
        .gte('created_at', weekAgo),
      db.from('founding_members').select('meta').not('meta->founding_year', 'is', null),
    ])
    const rows = (founding.data ?? []).map(
      (r) => ((r.meta ?? {}) as { founding_year?: { paid_at?: unknown; paid_cents?: unknown } }).founding_year ?? {},
    )
    return { booked: booked.count ?? 0, held: held.count ?? 0, ...foundingSince(rows) }
  } catch {
    return { booked: 0, held: 0, paid: 0, paidCents: 0 }
  }
}
