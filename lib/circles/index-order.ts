// THE HONEST ORDER OF THE CIRCLES INDEX (SCAN-1582, owner 2026-12-09: "strip it down to the core
// things and not over promise ... authentic and best practice sorting").
//
// A Circle earns its place on the list with what is real about it, never with a head count:
//
//   1. who runs it, in the owner's ruled order: Community, then House, then local Spaces
//   2. a meetup on the calendar, soonest first (the strongest sign a group is alive)
//   3. a meetup held lately (inside RECENT_DAYS), most recent first
//   4. nearest to the viewer's home base, when both ends are known
//   5. newest, so a Circle someone just started is seen
//
// Member count is not a key at any step. With a handful of Circles, "most members" only ranks the
// Host's own seat. Pure on purpose: no React, Next or Supabase, so the order is unit-tested.

import type { CircleKind } from '@/lib/circles/kind'

/** Below this many members a card names its Host instead of printing a count: a count of one is the
 *  Host, and reads as an empty room. */
export const SMALL_COUNT_FLOOR = 5

/** Below this many listed Circles the index is one plain list. Search, filters, sort, the map and the
 *  shelves come back by themselves at this size, when there is enough to browse. */
export const BROWSE_TOOLS_FLOOR = 12

/** How long a past meetup still counts as "lately". */
const RECENT_DAYS = 60
const DAY_MS = 24 * 60 * 60 * 1000

const KIND_RANK: Record<CircleKind, number> = { community: 0, frequency: 1, business: 2 }

export interface OrderFacts {
  name: string
  kind: CircleKind
  /** ISO start of the next listed meetup, or null. */
  nextAt?: string | null
  /** ISO start of the most recent past meetup, or null. */
  lastAt?: string | null
  /** Miles from the viewer's home base, or null when either end is unknown. */
  miles?: number | null
  createdAt: string
}

const time = (iso: string | null | undefined) => {
  const t = iso ? Date.parse(iso) : NaN
  return Number.isFinite(t) ? t : null
}

/** The comparator for the default order. `now` decides what "lately" means. */
export function honestCircleOrder(now: Date): (a: OrderFacts, b: OrderFacts) => number {
  const recentFloor = now.getTime() - RECENT_DAYS * DAY_MS
  const recent = (c: OrderFacts) => {
    const t = time(c.lastAt)
    return t != null && t >= recentFloor ? t : null
  }
  return (a, b) => {
    const kind = KIND_RANK[a.kind] - KIND_RANK[b.kind]
    if (kind) return kind
    const an = time(a.nextAt)
    const bn = time(b.nextAt)
    if (an != null || bn != null) {
      if (an == null) return 1
      if (bn == null) return -1
      if (an !== bn) return an - bn
    }
    const ar = recent(a)
    const br = recent(b)
    if (ar != null || br != null) {
      if (ar == null) return 1
      if (br == null) return -1
      if (ar !== br) return br - ar
    }
    if (a.miles != null || b.miles != null) {
      if (a.miles == null) return 1
      if (b.miles == null) return -1
      if (a.miles !== b.miles) return a.miles - b.miles
    }
    const created = (time(b.createdAt) ?? 0) - (time(a.createdAt) ?? 0)
    return created || a.name.localeCompare(b.name)
  }
}

/** The first name a card prints for its Host ("Hosted by Toni"). */
export function hostFirstName(displayName: string | null | undefined): string | null {
  const first = (displayName ?? '').trim().split(/\s+/)[0]
  return first || null
}

/** The line under a card's name. A small Circle names its Host and says where it is at; a count shows
 *  only once it means something. */
export function circleStandingLine(c: { member_count: number; hostName?: string | null }): string {
  const host = c.hostName ? `Hosted by ${c.hostName}` : null
  if (c.member_count >= SMALL_COUNT_FLOOR) return [`${c.member_count} members`, host].filter(Boolean).join(' · ')
  return [host, 'Just getting started'].filter(Boolean).join(' · ')
}

/** Who runs it, in a few words, for the corner of a card. */
export function circleKindLabel(c: { kind?: string | null; spaceName?: string | null }): string | null {
  if (c.kind === 'community') return 'Started by a neighbor'
  if (c.kind === 'frequency') return 'Frequency program'
  if (c.kind === 'business') return c.spaceName ? `From ${c.spaceName}` : 'From a local Space'
  return null
}
