/**
 * The rewards a player sees on their own Trail page (FH-031U): what the Trail offers on the edition
 * the run is playing, and where the run stands on each one. Read only. The tap goes to
 * POST /api/hunts/rewards/grant, and the database decides the grant (hunt_reward_grant); this list
 * only says which button to show, with the same eligibility rule the database applies
 * (`isEligible`, lib/hunts/rewards.ts).
 *
 * - Own run only: the run is read by its subject, so another player's run reads as nothing.
 * - A retired reward is not listed unless the run already holds it.
 * - Stock is shown as "none left", never as a number: the count is the venue's business.
 * - Any read that fails returns null, and the page shows no panel rather than a wrong button.
 * - Owner decision, 21 December 2026: a reward that names a stop goes only to players who confirmed it,
 *   also after that stop closed. When the page passes the stops that have left this run's route, a
 *   reward that names one the run never confirmed reads `out_of_reach`, and so does the reward for
 *   finishing when no stop is left, so the player is told before they finish and not by a button that
 *   never opens (lib/hunts/reward-reach.ts). A reward the run can claim or already holds is never
 *   marked: the database would still grant it.
 *
 * Dark: null until HUNTS_REWARDS_ENABLED (which needs HUNTS_CLAIMS_ENABLED) is on.
 */
import { db } from './commerce-store'
import { huntSwitchOn } from './flags'
import { rewardMissions } from './reward-reach'
import { isEligible, stockLeft } from './rewards'

type RunRewardState = 'held' | 'used' | 'lapsed' | 'ready' | 'locked' | 'none_left' | 'out_of_reach'
export type RunReward = {
  key: string
  title: string
  state: RunRewardState
  /** Only with `held`: the grant the player asks a hand-over code for. */
  grantId?: string
  /** Only with `out_of_reach`: a named stop closed, or the reward is for finishing and no stop is left. */
  why?: 'stop_closed' | 'no_finish'
  /** Only with `stop_closed`: keys of the closed stops it names that this run never confirmed. */
  closedStops?: string[]
}

/** Where the run's route stands, from the player page (lib/hunts/player.ts): stops closed and not confirmed by this run, and whether any stop is left. */
type RunRoute = { withdrawnStops: readonly string[]; ended: boolean }

type RewardRow = { id: string; reward_key: string; title: string; eligibility: unknown; stock: number | null; granted_count: number; retired_at: string | null }

export async function loadRunRewards(runId: string, profileId: string, route?: RunRoute): Promise<RunReward[] | null> {
  if (!huntSwitchOn('rewards')) return null
  const client = db()
  const { data: runRow, error: runError } = await client.from('hunt_runs').select('id, hunt_id, version_id, state').eq('id', runId).eq('subject_profile_id', profileId).maybeSingle()
  const run = runRow as { id: string; hunt_id: string; version_id: string; state: string } | null
  if (runError || !run) return null

  const [rewards, grants, progress] = await Promise.all([
    client.from('hunt_rewards').select('id, reward_key, title, eligibility, stock, granted_count, retired_at').eq('hunt_id', run.hunt_id).eq('version_id', run.version_id).order('created_at'),
    client.from('hunt_reward_grants').select('id, reward_id, state').eq('run_id', run.id),
    client.from('hunt_progress').select('mission_key').eq('run_id', run.id).eq('disposition', 'credited'),
  ])
  if (rewards.error || grants.error || progress.error) return null

  const held = new Map(((grants.data as { id: string; reward_id: string; state: string }[] | null) ?? []).filter((g) => g.state !== 'revoked').map((g) => [g.reward_id, g]))
  const creditedMissions = ((progress.data as { mission_key: string }[] | null) ?? []).map((p) => p.mission_key)
  const out: RunReward[] = []
  for (const r of (rewards.data as RewardRow[] | null) ?? []) {
    const grant = held.get(r.id)
    if (grant) {
      out.push({ key: r.reward_key, title: r.title, ...(grant.state === 'granted' ? { state: 'held', grantId: grant.id } : { state: grant.state === 'redeemed' ? 'used' : 'lapsed' }) })
      continue
    }
    if (r.retired_at) continue
    const missions = rewardMissions(r.eligibility)
    const eligible = isEligible(missions ? { missions } : { runState: 'completed' }, { state: run.state, creditedMissions })
    if (!eligible && route) {
      const closedStops = (missions ?? []).filter((k) => route.withdrawnStops.includes(k) && !creditedMissions.includes(k))
      if (closedStops.length > 0) {
        out.push({ key: r.reward_key, title: r.title, state: 'out_of_reach', why: 'stop_closed', closedStops })
        continue
      }
      if (!missions && route.ended) {
        out.push({ key: r.reward_key, title: r.title, state: 'out_of_reach', why: 'no_finish' })
        continue
      }
    }
    const state: RunRewardState = !eligible ? 'locked' : stockLeft({ stock: r.stock }, r.granted_count) === 0 ? 'none_left' : 'ready'
    out.push({ key: r.reward_key, title: r.title, state })
  }
  return out
}
