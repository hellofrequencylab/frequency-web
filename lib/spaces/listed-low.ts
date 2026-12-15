import { cache } from 'react'
import { createPublicClient } from '@/lib/supabase/public'

// LISTED LOW (owner 2026-12-15, LIVE-3964): "Don't make The Group or any of The Group's sub groups list
// very high on the index. No features." A Space whose preferences carry `listedLow: true` still lists,
// still has its pages and still shows on its own site. It just never leads a Frequency index:
//
//   - the Spaces directory and the home "on the map" ranking put it after every other Space,
//   - the directory's Featured and Founding rows never pick it,
//   - the event shelves (home, /discover, /events) put its gatherings after everyone else's.
//
// A switch in the preferences blob, like `directoryFeatured` (LIVE-1018): set by an operator, read
// here, never by the standing score, so standing stays the earned number it always was.

/** True when the Space is set to list low. Total: anything but `true` is off. */
export function readListedLow(preferences: unknown): boolean {
  if (!preferences || typeof preferences !== 'object' || Array.isArray(preferences)) return false
  return (preferences as Record<string, unknown>).listedLow === true
}

/** The rows with every `isLow` row moved after the rest, each group keeping its own order. PURE. */
export function sinkListedLow<T>(rows: readonly T[], isLow: (row: T) => boolean): T[] {
  const high: T[] = []
  const low: T[] = []
  for (const row of rows) (isLow(row) ? low : high).push(row)
  return low.length ? [...high, ...low] : [...rows]
}

/** The ids of every Space set to list low. Fail-safe to an empty set: a failed read moves nothing.
 *  REQUEST-CACHED. */
export const lowListedSpaceIds = cache(async (): Promise<Set<string>> => {
  try {
    const { data, error } = await createPublicClient().from('spaces').select('id').eq('preferences->>listedLow', 'true')
    if (error) return new Set()
    return new Set(((data ?? []) as { id: string }[]).map((r) => r.id))
  } catch {
    return new Set()
  }
})

/** Public event rows (the `public_events` RPC, which carries no Space) with the gatherings of a
 *  low-listed Space moved after the rest. One batched read of the hosting Space for just these ids.
 *  Fail-safe: any failed read returns the rows as they came. */
export async function sinkLowListedEvents<T extends { id: string }>(rows: readonly T[]): Promise<T[]> {
  if (rows.length === 0) return [...rows]
  const low = await lowListedSpaceIds()
  if (low.size === 0) return [...rows]
  try {
    const { data, error } = await createPublicClient()
      .from('events')
      .select('id, space_id, host_space_id')
      .in('id', rows.map((r) => r.id))
    if (error || !data) return [...rows]
    const lowEvents = new Set(
      (data as { id: string; space_id: string | null; host_space_id: string | null }[])
        .filter((e) => (e.host_space_id && low.has(e.host_space_id)) || (e.space_id && low.has(e.space_id)))
        .map((e) => e.id),
    )
    return sinkListedLow(rows, (r) => lowEvents.has(r.id))
  } catch {
    return [...rows]
  }
}
