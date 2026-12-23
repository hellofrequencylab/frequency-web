/**
 * What ending a partner venue changes for players, worked out before the organiser confirms it.
 * Pure: no database, no Next.
 *
 * Owner decision, 21 December 2026: a Trail stays finishable on the stops that are left, so the
 * organiser may end a partner even when the published rule needed that venue. Before this file the
 * organiser was refused (`breaks_route`) and had to publish a new version first, which was stricter
 * than the rule players already live by when a venue withdraws on its own. Now the organiser is told
 * plainly which stops close, whether the Trail can still be finished, and which rewards go out of
 * reach, and must confirm exactly that (lib/hunts/partner-store.ts `revokePartner`).
 *
 * The graph passed in carries today's closures (lib/hunts/run-store.ts `loadVersionGraph`), so a stop
 * that is already closed is not reported as closing again.
 */
import { createHash } from 'node:crypto'
import { closureBlockers, placementsAllClosed } from './closures'
import type { HuntGraph } from './graph'
import { closeVenue } from './graph/count-rules'
import { openStopCount } from './graph/withdrawn'
import { listInWords, rewardReachLine, rewardsOutOfReach, type RewardNeed } from './reward-reach'

export type RemovalEffects = Readonly<{
  /** Titles of the stops that close: every placement they have left is at this venue. Route order. */
  closingStops: string[]
  /** Stops still open to a visit afterwards. */
  stopsLeft: number
  /** No stop is left to visit: nobody can confirm a stop or finish. Earned credit stays. */
  trailEnds: boolean
  /** The published finish asked for more than will be left. Players finish on the stops that remain. */
  ruleShortened: boolean
  /** Rewards that can no longer be newly earned, with the titles of the closing stops each one names. */
  rewards: { title: string; why: 'stop_closed' | 'no_finish'; stops: string[] }[]
}>

/** What closing every placement at `venue` does to a live graph. */
export function removalEffects(input: { graph: HuntGraph; venue: string; titles: Readonly<Record<string, string>>; rewards: readonly RewardNeed[] }): RemovalEffects {
  const after = closeVenue(input.graph, input.venue)
  const before = new Map(input.graph.missions.map((m) => [m.mission_key, m]))
  const closing = after.missions.filter((m) => {
    const was = before.get(m.mission_key)
    return m.kind !== 'event' && placementsAllClosed(m) && !(was && placementsAllClosed(was))
  }).map((m) => m.mission_key)
  const title = (key: string) => input.titles[key] || 'A stop'
  const stops = after.missions.filter((m) => m.kind !== 'event')
  const stopsLeft = openStopCount(after)
  const trailEnds = stops.length > 0 && stopsLeft === 0
  return {
    closingStops: closing.map(title),
    stopsLeft,
    trailEnds,
    ruleShortened: !trailEnds && closureBlockers(input.graph, input.venue).length > 0,
    rewards: rewardsOutOfReach(input.rewards, new Set(closing), trailEnds && closing.length > 0).map((r) => ({ ...r, stops: r.stops.map(title) })),
  }
}

/**
 * A short fingerprint of what the organiser was shown. The confirm form carries it back, and the end
 * goes through only when it still matches what is true at that moment, so nobody confirms one set of
 * consequences and gets another.
 */
export function effectsToken(venue: string, effects: RemovalEffects): string {
  return createHash('sha256').update(JSON.stringify([venue, effects.closingStops, effects.stopsLeft, effects.trailEnds, effects.ruleShortened, effects.rewards])).digest('hex').slice(0, 24)
}

/** The sentences the organiser reads before confirming. Plain, one fact each. */
export function removalLines(effects: RemovalEffects, venueName: string): string[] {
  const lines: string[] = []
  const n = effects.closingStops.length
  if (n === 0) {
    lines.push(`No stop closes. ${venueName} hosts no stop that is open on the Trail right now.`)
  } else {
    lines.push(`${n === 1 ? 'This stop closes' : 'These stops close'}: ${listInWords(effects.closingStops)}. New visits there will not count. Anyone who already confirmed ${n === 1 ? 'it' : 'one'} keeps it.`)
  }
  if (effects.trailEnds) {
    lines.push('No stop is left after this, so the Trail ends for players. Nobody can confirm a stop or finish. What players earned stays with them.')
  } else {
    lines.push(`Players can still finish, on the ${effects.stopsLeft === 1 ? 'one stop that is' : `${effects.stopsLeft} stops that are`} left.`)
    if (effects.ruleShortened) lines.push('The Trail asked for more stops than will be left, so players finish on the ones that remain.')
  }
  for (const r of effects.rewards) lines.push(rewardReachLine(r))
  if (effects.rewards.length === 0 && n > 0 && !effects.trailEnds) lines.push('Every reward can still be earned.')
  return lines
}
