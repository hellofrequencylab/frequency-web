/**
 * Stops whose place has left the Trail (owner decision, 21 December 2026). Pure: no database, no Next.
 *
 * A stop is WITHDRAWN for a run when every placement it has is closed right now (its venue withdrew or
 * was ended, or its codes were pulled) and the run holds no credit for it. `closed` is live state the
 * caller supplies (lib/hunts/closures.ts); a published version never stores it.
 *
 * The rule, the same for a prerequisite and for the finish:
 * - A credit already earned at a stop that later left is kept and counts as before. That stop is not
 *   withdrawn for that run.
 * - A withdrawn stop is counted out. A rule that needs "all of" its members needs all of the ones that
 *   are left. "Any of" needs one of the ones that are left. "N of" needs no more than can still count.
 * - A withdrawn stop that others wait on is PASSED once its own prerequisites are met, so the stop
 *   after it opens when the stop before it is done, and never earlier.
 * - A finish always rests on at least one credit, and on at least one stop that can still be visited
 *   unless the run already holds every credit the published rule asks for. A Trail with no stop left
 *   has ended: `routeStanding` says so, and nobody finishes it by default.
 */
import { missionBucket } from './count-rules'
import { distinctMembers } from './rules'
import type { HuntGraph, Mission, RuleGroup } from './types'

const allClosed = (m: Mission): boolean => {
  const placements = Array.isArray(m.placements) ? m.placements.filter((p) => p !== null && typeof p === 'object') : []
  return placements.length > 0 && placements.every((p) => p.closed === true)
}

/** The finale is an Event door, not a stop (lib/hunts/finale-draft.ts `isFinaleMission`). */
const isStop = (m: Mission): boolean => m.kind !== 'event'

/** Keys of the stops this run can no longer visit and holds no credit for. `skip` are lost forks, which are not withdrawn. */
export function withdrawnKeys(missions: readonly Mission[], credited: { has(key: string): boolean }, skip?: ReadonlySet<string>): Set<string> {
  return new Set(missions.filter((m) => allClosed(m) && !credited.has(m.mission_key) && !skip?.has(m.mission_key)).map((m) => m.mission_key))
}

type Live = { buckets: ReadonlyMap<string, string>; gone: ReadonlySet<string>; passed: ReadonlySet<string>; byKey: ReadonlyMap<string, Mission> }

function groupLive(g: RuleGroup, live: Live): boolean {
  const members = distinctMembers(g)
  const left = members.filter((k) => !live.gone.has(k))
  const out = members.filter((k) => live.gone.has(k))
  if (g.logic === 'all') return members.length > 0 && left.every((k) => live.buckets.has(k)) && out.every((k) => live.passed.has(k))
  if (left.length === 0) return out.some((k) => live.passed.has(k))
  const seen = new Set<string>()
  const reachable = new Set<string>()
  for (const k of left) {
    const b = live.buckets.get(k)
    if (b !== undefined) seen.add(b)
    const m = live.byKey.get(k)
    reachable.add(b ?? (m ? missionBucket(m) : k))
  }
  if (g.logic === 'any') return seen.size >= 1
  if (typeof g.min_count !== 'number' || g.min_count < 1) return false
  return seen.size >= Math.min(g.min_count, reachable.size)
}

/**
 * A checker for rule groups with the withdrawn stops counted out. With no withdrawn stop it gives the
 * published rule's own answer.
 */
export function liveRules(missions: readonly Mission[], buckets: ReadonlyMap<string, string>, gone: ReadonlySet<string>): (groups: readonly RuleGroup[]) => boolean {
  const byKey = new Map(missions.map((m) => [m.mission_key, m]))
  const passed = new Set<string>()
  const live: Live = { buckets, gone, passed, byKey }
  const satisfied = (groups: readonly RuleGroup[]) => groups.every((g) => groupLive(g, live))
  // A withdrawn stop is passed once its own prerequisites are met. The graph has no cycle, so one
  // sweep per withdrawn stop is enough to settle a chain of them.
  for (let sweep = 0; sweep < gone.size; sweep++) {
    let moved = false
    for (const key of gone) {
      const m = byKey.get(key)
      if (!m || passed.has(key) || !satisfied(m.rule_groups)) continue
      passed.add(key)
      moved = true
    }
    if (!moved) break
  }
  return satisfied
}

/** Is any stop still open to a visit? A stop with no placement is not tied to a venue and stays open. */
export function openStopCount(graph: HuntGraph): number {
  return graph.missions.filter((m) => isStop(m) && !allClosed(m)).length
}

type RouteStanding = {
  /** `shortened`: a stop left and the Trail goes on without it. `ended`: no stop is left to visit. */
  state: 'open' | 'shortened' | 'ended'
  /** Stops this run can no longer visit and holds no credit for. Sorted. */
  withdrawn: string[]
  /** Stops that can still take a visit. */
  open: number
}

/** Where one run stands on a Trail whose places may have left. `creditedKeys` are the run's own credits. */
export function routeStanding(graph: HuntGraph, creditedKeys: readonly string[]): RouteStanding {
  const stops = graph.missions.filter(isStop)
  const withdrawn = [...withdrawnKeys(stops, new Set(creditedKeys))].sort()
  const open = openStopCount(graph)
  return { state: stops.length > 0 && open === 0 ? 'ended' : withdrawn.length > 0 ? 'shortened' : 'open', withdrawn, open }
}
