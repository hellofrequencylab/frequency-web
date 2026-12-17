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

/** Public event rows (the `public_events` RPC, which carries no Space) reordered so the seats of a
 *  short shelf go to gatherings people can say yes to (LIVE-4487). Three bands, each keeping its own
 *  order: hosted (a person or a Space hosts it and takes RSVPs) first, then unclaimed found listings
 *  (no host, no hosting Space, never claimed: their page offers Remind me, not RSVP), then the
 *  gatherings of a low-listed Space (LIVE-3964) last. One batched read of these ids. Fail-safe: any
 *  failed read returns the rows as they came. */
export async function sinkLowListedEvents<T extends { id: string }>(rows: readonly T[]): Promise<T[]> {
  if (rows.length === 0) return [...rows]
  const low = await lowListedSpaceIds()
  try {
    const { data, error } = await createPublicClient()
      .from('events')
      .select('id, space_id, host_space_id, host_id, claimed_at')
      .in('id', rows.map((r) => r.id))
    if (error || !data) return [...rows]
    const band = new Map(
      (data as ShelfEventRow[]).map((e) => [e.id, shelfBand(e, low)] as const),
    )
    // Array.prototype.sort is stable, so each band keeps the order the rows came in.
    return [...rows].sort((a, b) => bandOf(band, a.id) - bandOf(band, b.id))
  } catch {
    return [...rows]
  }
}

interface ShelfEventRow {
  id: string
  space_id: string | null
  host_space_id: string | null
  host_id: string | null
  claimed_at: string | null
}

/** 0 hosted, 1 an unclaimed found listing, 2 a low-listed Space's gathering. PURE. */
export function shelfBand(e: Omit<ShelfEventRow, 'id'>, lowSpaceIds: ReadonlySet<string>): number {
  if ((e.host_space_id && lowSpaceIds.has(e.host_space_id)) || (e.space_id && lowSpaceIds.has(e.space_id))) return 2
  if (!e.host_id && !e.host_space_id && !e.claimed_at) return 1
  return 0
}

function bandOf(band: ReadonlyMap<string, number>, id: string): number {
  return band.get(id) ?? 0
}
