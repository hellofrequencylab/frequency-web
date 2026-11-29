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
 *
 * Dark: null until HUNTS_REWARDS_ENABLED (which needs HUNTS_CLAIMS_ENABLED) is on.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { huntSwitchOn } from './flags'
import { isEligible, stockLeft } from './rewards'

// eslint-disable-next-line no-restricted-syntax -- the hunt tables are not in the generated types yet (ADR-246 exception)
const db = () => createAdminClient() as unknown as SupabaseClient

type RunRewardState = 'held' | 'ready' | 'locked' | 'none_left'
export type RunReward = { key: string; title: string; state: RunRewardState }

type RewardRow = { id: string; reward_key: string; title: string; eligibility: unknown; stock: number | null; granted_count: number; retired_at: string | null }

const missionsOf = (eligibility: unknown): readonly string[] | null => {
  const m = eligibility && typeof eligibility === 'object' ? (eligibility as { missions?: unknown }).missions : null
  return Array.isArray(m) ? m.filter((k): k is string => typeof k === 'string') : null
}

export async function loadRunRewards(runId: string, profileId: string): Promise<RunReward[] | null> {
  if (!huntSwitchOn('rewards')) return null
  const client = db()
  const { data: runRow, error: runError } = await client.from('hunt_runs').select('id, hunt_id, version_id, state').eq('id', runId).eq('subject_profile_id', profileId).maybeSingle()
  const run = runRow as { id: string; hunt_id: string; version_id: string; state: string } | null
  if (runError || !run) return null

  const [rewards, grants, progress] = await Promise.all([
    client.from('hunt_rewards').select('id, reward_key, title, eligibility, stock, granted_count, retired_at').eq('hunt_id', run.hunt_id).eq('version_id', run.version_id).order('created_at'),
    client.from('hunt_reward_grants').select('reward_id, state').eq('run_id', run.id),
    client.from('hunt_progress').select('mission_key').eq('run_id', run.id).eq('disposition', 'credited'),
  ])
  if (rewards.error || grants.error || progress.error) return null

  const held = new Set(((grants.data as { reward_id: string; state: string }[] | null) ?? []).filter((g) => g.state !== 'revoked').map((g) => g.reward_id))
  const creditedMissions = ((progress.data as { mission_key: string }[] | null) ?? []).map((p) => p.mission_key)
  const out: RunReward[] = []
  for (const r of (rewards.data as RewardRow[] | null) ?? []) {
    if (held.has(r.id)) {
      out.push({ key: r.reward_key, title: r.title, state: 'held' })
      continue
    }
    if (r.retired_at) continue
    const missions = missionsOf(r.eligibility)
    const eligible = isEligible(missions ? { missions } : { runState: 'completed' }, { state: run.state, creditedMissions })
    const state: RunRewardState = !eligible ? 'locked' : stockLeft({ stock: r.stock }, r.granted_count) === 0 ? 'none_left' : 'ready'
    out.push({ key: r.reward_key, title: r.title, state })
  }
  return out
}
