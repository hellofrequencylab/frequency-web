/**
 * Frequency Hunts capability switches (FH-011). Every Hunt capability ships dark: blank means off,
 * and `1` / `true` / `on` means on (envFlag). Each switch needs the one before it, so switching a
 * lower rung on alone never opens a path to something above it that is still off. Reads happen at
 * call time so a test can set the variable and ask again.
 *
 * Rungs, lowest first:
 *   HUNTS_ENABLED          public browse, entry and the player's own run
 *   HUNTS_CLAIMS_ENABLED   a scan or proof may credit a mission (hunt_claim_apply)
 *   HUNTS_REWARDS_ENABLED  a credit may grant a reward through the outbox
 *   HUNTS_AUTHORING_ENABLED  creators may draft and publish Hunts
 *   HUNTS_WORKER_ENABLED   the outbox worker may lease and deliver rows
 *   HUNTS_COMMERCE_ENABLED paid Experience Passes, store-item benefits and the finance view (FH-036..040)
 *
 * Authoring and the worker are independent of the player rungs, but each still needs HUNTS_ENABLED.
 *
 * Expansion switches (FH-048T, owner ruling 2026-11-29: "All seven"). Each expansion has a switch of its
 * own under the rung that used to open it, so it can launch or roll back alone. It is on only when its
 * own variable and every rung above it are on:
 *   HUNTS_TEAMS_ENABLED     Expedition teams (needs claims)
 *   HUNTS_BRANCHES_ENABLED  forks and Mystery answers: authoring one, and judging a guess (needs claims)
 *   HUNTS_EDITIONS_ENABLED  releasing a new edition and the two import doors (needs authoring)
 *   HUNTS_PARTNERS_ENABLED  partner venue invites and the partner pages (needs authoring)
 *   HUNTS_GIFTS_ENABLED     a Trail's donation ask (needs commerce)
 *   HUNTS_SPONSORS_ENABLED  freezing and invoicing a sponsor milestone (needs commerce)
 *   HUNTS_PASSES_ENABLED    selling a paid Experience Pass through the pass rules (needs commerce)
 * The three money switches stop NEW money only. Refunds, the gift mirror, a sponsor's payment sync and
 * the finance view read HUNTS_COMMERCE_ENABLED alone, so stopping an expansion never stops its refunds.
 */
import { envFlag } from '@/lib/env/string'

export type HuntSwitch =
  | 'enabled' | 'claims' | 'rewards' | 'authoring' | 'worker' | 'commerce'
  | 'teams' | 'branches' | 'editions' | 'partners' | 'gifts' | 'sponsors' | 'passes'

export const HUNT_SWITCH_KEYS: Record<HuntSwitch, string> = {
  enabled: 'HUNTS_ENABLED',
  claims: 'HUNTS_CLAIMS_ENABLED',
  rewards: 'HUNTS_REWARDS_ENABLED',
  authoring: 'HUNTS_AUTHORING_ENABLED',
  worker: 'HUNTS_WORKER_ENABLED',
  commerce: 'HUNTS_COMMERCE_ENABLED',
  teams: 'HUNTS_TEAMS_ENABLED',
  branches: 'HUNTS_BRANCHES_ENABLED',
  editions: 'HUNTS_EDITIONS_ENABLED',
  partners: 'HUNTS_PARTNERS_ENABLED',
  gifts: 'HUNTS_GIFTS_ENABLED',
  sponsors: 'HUNTS_SPONSORS_ENABLED',
  passes: 'HUNTS_PASSES_ENABLED',
}

/** The seven expansions, each with a switch of its own. Also the closed `expansion` dimension in lib/hunts/analytics.ts. */
export const HUNT_EXPANSIONS = ['teams', 'branches', 'editions', 'partners', 'gifts', 'sponsors', 'passes'] as const satisfies readonly HuntSwitch[]
export type HuntExpansion = (typeof HUNT_EXPANSIONS)[number]

/** What each switch needs on first. A switch is on only when its own variable and every parent are on. */
const PARENT: Record<HuntSwitch, HuntSwitch | null> = {
  enabled: null,
  claims: 'enabled',
  rewards: 'claims',
  authoring: 'enabled',
  worker: 'enabled',
  commerce: 'enabled',
  teams: 'claims',
  branches: 'claims',
  editions: 'authoring',
  partners: 'authoring',
  gifts: 'commerce',
  sponsors: 'commerce',
  passes: 'commerce',
}

export function huntSwitchOn(name: HuntSwitch): boolean {
  if (!envFlag(HUNT_SWITCH_KEYS[name])) return false
  const parent = PARENT[name]
  return parent ? huntSwitchOn(parent) : true
}
