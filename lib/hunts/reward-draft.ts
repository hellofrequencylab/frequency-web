/**
 * The author's half of a Trail's rewards (LIVE-4741). Pure: no database, no Next, no network.
 *
 * An author may promise up to three things to everyone who finishes. They live on the draft as `rewards`,
 * and publish writes them to `hunt_rewards` for that edition, which is the only place the player's list and
 * the grant look (lib/hunts/reward-list.ts, `hunt_reward_grant`). A blank count means no limit.
 */
import { eligibilityJson, parseRewardSpec, type RewardKind } from './rewards'

export type DraftReward = { title: string; stock: number | null }

export const MAX_REWARDS = 3
const MAX_STOCK = 100_000

/** The draft field, read off untrusted input. Absent when there is none, so older drafts read back unchanged. */
export function rewardsDraftField(value: unknown): { rewards?: DraftReward[] } {
  const rewards = (Array.isArray(value) ? value.slice(0, MAX_REWARDS) : []).map((v) => {
    const r = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
    const stock = r.stock
    return {
      title: typeof r.title === 'string' ? r.title.slice(0, 120) : '',
      stock: typeof stock === 'number' && Number.isInteger(stock) && stock >= 1 && stock <= MAX_STOCK ? stock : null,
    }
  })
  return rewards.length > 0 ? { rewards } : {}
}

/** The count as typed: a whole number from 1, or null for no limit. */
export function stockFrom(typed: string): number | null {
  const n = Number(typed.trim())
  return typed.trim() && Number.isInteger(n) && n >= 1 && n <= MAX_STOCK ? n : null
}

export const rewardsReady = (rewards: readonly DraftReward[]): boolean => rewards.every((r) => r.title.trim() !== '')

type RewardRow = { reward_key: string; title: string; kind: RewardKind; eligibility: Record<string, unknown>; stock: number | null; per_player_limit: number; stock_terms: string }

/** What publish writes: one row per promise, for finishing the Trail, one to a player. */
export function rewardRows(rewards: readonly DraftReward[] | undefined): RewardRow[] {
  return (rewards ?? []).map((r, i) => {
    const parsed = parseRewardSpec({ key: `reward-${i + 1}`, title: r.title, stock: r.stock })
    if (!parsed.ok) throw new Error(parsed.reason)
    const s = parsed.spec
    return { reward_key: s.key, title: s.title, kind: s.kind, eligibility: eligibilityJson(s.eligibility), stock: s.stock, per_player_limit: s.perPlayerLimit, stock_terms: s.stockTerms }
  })
}
