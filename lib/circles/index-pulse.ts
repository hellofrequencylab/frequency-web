import 'server-only'
import { createPublicClient } from '@/lib/supabase/public'
import { HOME_TZ, dayInZone } from '@/lib/time/zone'
import { seriesUpcomingFloor } from '@/lib/events/series'
import { belongsToCircle, circleEventVisibilities, type CircleEventRow } from '@/lib/events/circle-upcoming'

// THE PULSE OF EACH LISTED CIRCLE (SCAN-1582): its next listed meetup and its most recent one, read
// once for the whole index so the default order can lead with what is really happening
// (lib/circles/index-order.ts). Public meetups only, through the viewer's own client (or the anon one on a public page), so the list
// says nothing a visitor could not see on the Circle's page. Same belongs-to rule as the Circle page
// (lib/events/circle-upcoming.ts): creation scope or an approved placement, re-checked in JS.
//
// FAIL-SAFE: a read that fails returns an empty pulse and says so in the log. The index then falls
// back to nearest and newest; it never breaks over an ordering signal.

export interface CirclePulse {
  nextAt: string | null
  lastAt: string | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// `location` is NOT here on purpose: anon and authenticated hold column-level SELECT on events and
// `location` is not among the granted columns (SEC-049), so naming it fails the WHOLE read with
// 42501 and the index silently loses its ordering signal. The pulse only needs time and ownership.
const COLUMNS = 'id, title, slug, starts_at, scope_id, scope_type, scope_circle_id'

export async function loadCirclePulse(
  as: 'viewer' | 'public',
  circleIds: string[],
  now: Date = new Date(),
): Promise<Map<string, CirclePulse>> {
  const out = new Map<string, CirclePulse>()
  const ids = circleIds.filter((id) => UUID.test(id))
  if (ids.length === 0) return out
  // The cookie-reading client is imported only when asked for, so a cached public page that calls
  // this with 'public' never pulls request state into its module graph.
  const supabase = as === 'public' ? createPublicClient() : await (await import('@/lib/supabase/server')).createClient()
  const floor = seriesUpcomingFloor(dayInZone(now, HOME_TZ))
  const list = ids.join(',')
  const base = () =>
    supabase
      .from('events')
      .select(COLUMNS)
      .or(`scope_id.in.(${list}),scope_circle_id.in.(${list})`)
      .eq('status', 'published')
      .eq('is_cancelled', false)
      .is('removed_at', null)
      .in('visibility', circleEventVisibilities(false))
  try {
    const [next, last] = await Promise.all([
      base().gte('starts_at', floor).order('starts_at', { ascending: true }).limit(500),
      base().lt('starts_at', floor).order('starts_at', { ascending: false }).limit(500),
    ])
    if (next.error) throw next.error
    if (last.error) throw last.error
    const slot = (id: string) => {
      let p = out.get(id)
      if (!p) out.set(id, (p = { nextAt: null, lastAt: null }))
      return p
    }
    const owners = (row: CircleEventRow) => ids.filter((id) => belongsToCircle(row, id))
    // Both reads arrive already ordered, so the first row seen for a Circle is the one that counts.
    for (const row of (next.data ?? []) as unknown as CircleEventRow[]) {
      if (!row.starts_at) continue
      for (const id of owners(row)) slot(id).nextAt ??= row.starts_at
    }
    for (const row of (last.data ?? []) as unknown as CircleEventRow[]) {
      if (!row.starts_at) continue
      for (const id of owners(row)) slot(id).lastAt ??= row.starts_at
    }
  } catch (e) {
    console.error('[circle-pulse] read failed; the Circles index orders without meetups:', e instanceof Error ? e.message : e)
    return new Map()
  }
  return out
}
