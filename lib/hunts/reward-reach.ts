/**
 * Which rewards a closed stop puts out of reach. Pure: no database, no Next.
 *
 * A reward is earned one of two ways (lib/hunts/rewards.ts): by finishing, or by holding a credit at
 * each stop it names. The database decides every grant (hunt_reward_grant) and never waives a named
 * stop. So when a named stop closes (its venue withdrew, was ended by the organiser, its Space is not
 * active, or its codes were pulled), the reward goes only to players who confirmed that stop before it
 * closed. Owner decision, 21 December 2026: say so before anyone finishes, to the organiser and to the
 * player. This module is the one rule behind both sentences, and behind what the organiser reads
 * before ending a partner (lib/hunts/partner-removal.ts).
 */

/** A reward's stop keys, or null when it is earned by finishing. */
export function rewardMissions(eligibility: unknown): string[] | null {
  const m = eligibility && typeof eligibility === 'object' ? (eligibility as { missions?: unknown }).missions : null
  return Array.isArray(m) ? m.filter((k): k is string => typeof k === 'string') : null
}

export type RewardNeed = Readonly<{ title: string; missions: readonly string[] | null }>

type RewardOutOfReach = Readonly<{
  title: string
  /** `stop_closed`: it names a closed stop. `no_finish`: it is for finishing and no stop is left to visit. */
  why: 'stop_closed' | 'no_finish'
  /** Keys of the closed stops it names, in the order the reward lists them. Empty for `no_finish`. */
  stops: string[]
}>

/**
 * The rewards that cannot be newly earned while `closedStops` are closed. `noStopOpen` adds the rewards
 * for finishing: with no stop left to visit nobody new can finish. A reward that names no closed stop
 * is left out, and so is every reward for finishing while a stop is still open.
 */
export function rewardsOutOfReach(rewards: readonly RewardNeed[], closedStops: { has(key: string): boolean }, noStopOpen = false): RewardOutOfReach[] {
  const out: RewardOutOfReach[] = []
  for (const r of rewards) {
    if (r.missions === null) {
      if (noStopOpen) out.push({ title: r.title, why: 'no_finish', stops: [] })
      continue
    }
    const stops = r.missions.filter((k) => closedStops.has(k))
    if (stops.length > 0) out.push({ title: r.title, why: 'stop_closed', stops })
  }
  return out
}

/** "A", "A and B", "A, B and C". */
export function listInWords(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? ''
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

/** The organiser's sentence for one reward out of reach. `stops` are stop titles here. */
export function rewardReachLine(r: { title: string; why: 'stop_closed' | 'no_finish'; stops: readonly string[] }): string {
  return r.why === 'no_finish'
    ? `${r.title} is for finishing. Nobody new can earn it, unless they already confirmed every stop the Trail asks for.`
    : `${r.title} needs ${listInWords(r.stops)}. Only players who already confirmed ${r.stops.length === 1 ? 'that stop' : 'those stops'} can claim it.`
}

/**
 * The player's sentence for a reward of their own that is out of reach, or null when it is not. A stop
 * the player has not visited is named by its number only: its place stays hidden (lib/hunts/player.ts).
 * "For now" is true: a venue that comes back reopens its stop.
 */
export function playerRewardNote(r: { why?: 'stop_closed' | 'no_finish'; closedStops?: readonly string[] }, positions: ReadonlyMap<string, number>): string | null {
  if (r.why === 'no_finish') return 'This reward is for finishing, and no stop is left to visit. It cannot be unlocked for now.'
  if (r.why !== 'stop_closed') return null
  const named = (r.closedStops ?? []).map((k) => positions.get(k)).filter((n): n is number => typeof n === 'number').sort((a, b) => a - b).map((n) => `Stop ${n}`)
  if (named.length === 0) return 'This reward needs a stop that has closed. You had not confirmed it, so the reward cannot be unlocked for now.'
  return `This reward needs ${listInWords(named)}, which ${named.length === 1 ? 'has' : 'have'} closed. You had not confirmed ${named.length === 1 ? 'it' : 'them'}, so the reward cannot be unlocked for now.`
}
