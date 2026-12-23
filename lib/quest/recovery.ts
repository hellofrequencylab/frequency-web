// The Quest: the scheduled recovery pass (Path B, Programs, round 5).
//
// `recoverJourneyRewards` (lib/quest/complete.ts) finishes one member's interrupted rewards. This
// is the entry point a scheduler calls: it asks who needs that, and runs it for a bounded number
// of members. It writes nothing itself, so everything it does is as safe to repeat as that pass:
// a second run, or two runs at the same moment, pay nothing twice (the database functions decide
// under their own locks, test/local-db/programs_quest_settle.py and programs_quest_unpaid_claims.py).
//
// BOUNDED: at most `limit` members a run (1 to 200, default 25), and it stops before the next
// member once `exhausted()` says the caller's clock is spent. The shape is the one a cron route
// passes from lib/cron/budget.ts: `{ limit: budget.items, exhausted: budget.exhausted }`.
//
// WHO IT LOOKS AT comes from quest_reward_recovery_candidates
// (supabase/migrations/20270402110300_quest_unpaid_claims_repair.sql). That migration is a
// proposal, so when the function is not installed this falls back to a small scan: this season's
// newest completions that have no finish purse claim after ten minutes. When the function is
// installed and fails, the run does nothing and says so; the next run tries again.
//
// NOT REGISTERED ANYWHERE. The cron route and its schedule are shared files (Path A's).
// Server-only: both steps it calls live in lib/quest/complete.ts, which holds the service-role
// client; this file opens no client of its own. Never throws.

import { listRewardRecoveryMembers, recoverJourneyRewards } from '@/lib/quest/complete'

const RECOVERY_DEFAULT_LIMIT = 25
export const RECOVERY_MAX_LIMIT = 200

interface JourneyRewardRecoveryResult {
  /** Members this run settled (each one is a full, repeatable pass). */
  checked: number
  /** Rewards paid on this run, across those members. */
  repaired: number
  /** Where the list of members came from: the database function, the fallback scan, or nowhere
   *  (no season, or the function failed). */
  source: 'function' | 'scan' | 'none'
  /** True when the run stopped on the caller's clock with members left. */
  stopped: boolean
}

/** PURE. The batch size a run really uses. */
export function recoveryLimit(limit: number | undefined): number {
  const n = Math.floor(Number(limit ?? RECOVERY_DEFAULT_LIMIT))
  if (!Number.isFinite(n)) return RECOVERY_DEFAULT_LIMIT
  return Math.min(RECOVERY_MAX_LIMIT, Math.max(1, n))
}

export async function runJourneyRewardRecovery(
  opts: {
    /** Members one run settles. Clamped to 1..200. */
    limit?: number
    /** Wall-clock check from the caller's budget; true means stop before the next member. */
    exhausted?: () => boolean
    /** Injectable clock for tests. */
    now?: () => number
  } = {},
): Promise<JourneyRewardRecoveryResult> {
  const none: JourneyRewardRecoveryResult = { checked: 0, repaired: 0, source: 'none', stopped: false }
  try {
    const limit = recoveryLimit(opts.limit)
    const exhausted = opts.exhausted ?? (() => false)
    const { source, members: found } = await listRewardRecoveryMembers(limit, (opts.now ?? Date.now)())
    if (source === 'none') return none
    // Never more than the limit, whatever came back.
    const members = [...new Set(found)].slice(0, limit)

    let checked = 0
    let repaired = 0
    for (const profileId of members) {
      if (exhausted()) return { checked, repaired, source, stopped: true }
      repaired += await recoverJourneyRewards(profileId) // never throws
      checked += 1
    }
    return { checked, repaired, source, stopped: false }
  } catch (err) {
    console.error('[runJourneyRewardRecovery]', err instanceof Error ? err.message : err)
    return none
  }
}
