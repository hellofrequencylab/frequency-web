/**
 * Live closures (FH-030S): which placements of a published version cannot take a visit right now, and
 * whether a planned closure would leave players with no way to finish. Pure: no database, no Next.
 *
 * A published version never stores `closed`. It is live state, read fresh for each request:
 * - a placement that was revoked (hunt_placements.revoked_at) is closed;
 * - a venue whose partner row is not in force (withdrawn, suspended, expired, not yet effective) is
 *   closed, and so is every placement there. A venue with no partner row at all is the Space that runs
 *   the Hunt, or no venue, and stays open;
 * - a venue whose Space is not active (suspended, archived, any other status) is closed, partner or
 *   not, until the Space is active again (owner decision, 21 December 2026).
 * The claim path refuses all three on its own (hunt_claim_apply, migrations 20270346081000 and
 * 20270402120100); this module is what lets the player page and the organiser screens say so before
 * anyone walks there, and what refuses the visit while 20270402120100 is not installed.
 */
import { validateGraph } from './graph'
import { closeVenue } from './graph/count-rules'
import type { Blocker, HuntGraph } from './graph'
import type { PartnerRow } from './authz'
import { partnerLive } from './partners'

type PartnerState = Pick<PartnerRow, 'spaceId' | 'status' | 'effectiveAt' | 'revokedAt'>

/** What a player reads at a stop whose place is closed. Plain, and it says what still counts. */
export const CLOSED_STOP_MESSAGE = 'This place is closed for now, so this stop cannot be visited. Your other stops still count.'

/** What a player reads when the Trail, or the stop, is outside its dates or no longer running. */
const TRAIL_CLOSED_MESSAGE = 'This Trail is not open right now, so this stop cannot be confirmed. The stops you already confirmed still count.'

/** What a player reads, once, above the stops when a place has left and the Trail goes on without it. */
export const ROUTE_SHORTENED_MESSAGE = 'A place on this Trail has closed. You can still finish on the stops that are left, and the stops you confirmed still count.'

/** What a player reads when every place has left: nothing to visit, nothing lost. */
export const ROUTE_ENDED_MESSAGE = 'Every place on this Trail has closed, so there is no stop left to visit. The stops you confirmed still count.'

/**
 * The claim command's answers that mean "closed", not "something went wrong" (hunt_claim_apply): the
 * venue's partner row is not in force, or the Trail or stop is outside its dates or not running. A
 * player mid-route reads which one, on the typed form and on the scan landing alike. Null for any
 * other answer.
 */
export function closedAnswer(result: string | null | undefined): 'place_closed' | 'trail_closed' | null {
  if (result === 'venue_not_active') return 'place_closed'
  if (result === 'outside_window' || result === 'hunt_not_live' || result === 'mission_closed') return 'trail_closed'
  return null
}

/** The words for a `closedAnswer`. */
export const closedAnswerMessage = (answer: 'place_closed' | 'trail_closed'): string =>
  answer === 'place_closed' ? CLOSED_STOP_MESSAGE : TRAIL_CLOSED_MESSAGE

/** Venues with a partner row and none of them in force at `now`, and venues whose Space is not active. Sorted. */
export function closedVenues(partners: readonly PartnerState[], now: string, inactiveSpaces: Iterable<string> = []): Set<string> {
  const live = new Set(partners.filter((p) => partnerLive(p, now)).map((p) => p.spaceId))
  return new Set([...partners.map((p) => p.spaceId).filter((id) => !live.has(id)), ...inactiveSpaces].sort())
}

/** Of the Space rows read for a version's venues, the ones that are not active. A venue with no row read is left open. */
export function inactiveSpaces(rows: readonly { id: string; status: string }[]): Set<string> {
  return new Set(rows.filter((s) => s.status !== 'active').map((s) => s.id))
}

/** The placements of a version that are closed now: revoked, or sitting at a closed venue. */
export function closedPlacements(
  bindings: readonly { placement_id: string; venue_space_id: string | null }[],
  revoked: ReadonlySet<string>,
  venues: ReadonlySet<string>,
): Set<string> {
  return new Set(bindings.filter((b) => revoked.has(b.placement_id) || (b.venue_space_id !== null && venues.has(b.venue_space_id))).map((b) => b.placement_id))
}

const blockerId = (b: Blocker) => `${b.code}:${[...b.mission_keys].sort().join(',')}`

/**
 * The blockers that closing `venue` would add to a live graph (which already carries today's closures).
 * Empty means players can still finish by the published rule, in every region, without that venue.
 * Any blocker means the rule can no longer be met as published, and players finish on the stops that
 * are left (owner decision, 21 December 2026). It refuses nothing: the organiser is told before
 * confirming (lib/hunts/partner-removal.ts `removalEffects`).
 */
export function closureBlockers(graph: HuntGraph, venue: string): Blocker[] {
  const before = new Set(validateGraph(graph).blockers.map(blockerId))
  return validateGraph(closeVenue(graph, venue)).blockers.filter((b) => !before.has(blockerId(b)))
}

/** The same graph with the placements in `closed` marked closed. With none closed it is the graph itself. */
export function markClosed(graph: HuntGraph, closed: readonly string[] | null | undefined): HuntGraph {
  if (!closed || closed.length === 0) return graph
  const ids = new Set(closed)
  return {
    ...graph,
    missions: graph.missions.map((m) =>
      Array.isArray(m.placements) && m.placements.some((p) => ids.has(p.placement_key))
        ? { ...m, placements: m.placements.map((p) => (ids.has(p.placement_key) ? { ...p, closed: true } : p)) }
        : m),
  }
}

/** Does every placement of this mission sit somewhere closed? A mission with no placement never is. */
export function placementsAllClosed(mission: HuntGraph['missions'][number]): boolean {
  const placements = Array.isArray(mission.placements) ? mission.placements : []
  return placements.length > 0 && placements.every((p) => p.closed === true)
}
