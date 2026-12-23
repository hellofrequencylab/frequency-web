import { beforeEach, describe, expect, it, vi } from 'vitest'

// The scheduled recovery pass: bounded, repeatable, and it pays an old unpaid claim once.
//
// MOCKED. The admin client is an in-memory fake. Its `rpc` stands in for the database functions of
// supabase/migrations/20270402110100 and 20270402110300 and repeats their rules: one purse per
// recorded completion; an old claim with no ledger row is paid once it is older than the wait and
// the member's finish ledger rows are fewer than their aged claims. The real functions, their
// locks and four clients racing are in test/local-db/programs_quest_unpaid_claims.py (real
// PostgreSQL). What this file proves is the TypeScript: who the pass is run for, that a run never
// exceeds its limit or its clock, that a second run pays nothing, and what happens when the
// functions are not installed or fail.

type Row = Record<string, unknown>
const store: Record<string, Row[]> = {}
const tbl = (t: string): Row[] => (store[t] ??= [])
const SEASON = 3
const NOW = Date.parse('2026-12-21T12:00:00Z')
const OLD = new Date(NOW - 60 * 60_000).toISOString()
const FRESH = new Date(NOW - 60_000).toISOString()

const io = vi.hoisted(() => ({
  installed: true,
  failing: null as string | null,
  season: 3 as number | null,
  rpcCalls: [] as { fn: string; args: Record<string, unknown> }[],
  claimsReadFails: false,
  handBack: null as string[] | null,
}))

function from(table: string) {
  const filters: Array<(r: Row) => boolean> = []
  let limit = Infinity
  let mode: 'select' | 'update' | 'delete' = 'select'
  let patch: Row = {}
  const run = () => {
    const hit = tbl(table).filter((r) => filters.every((f) => f(r))).slice(0, limit)
    if (mode === 'update') for (const r of hit) Object.assign(r, patch)
    if (mode === 'delete') store[table] = tbl(table).filter((r) => !hit.includes(r))
    return hit.map((r) => ({ ...r }))
  }
  const api: Record<string, unknown> = {
    select: () => api,
    order: () => api,
    limit: (n: number) => { limit = n; return api },
    eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return api },
    lte: (c: string, v: string) => { filters.push((r) => String(r[c]) <= v); return api },
    in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return api },
    update: (payload: Row) => { mode = 'update'; patch = payload; return api },
    delete: () => { mode = 'delete'; return api },
    insert: async (payload: Row) => {
      if (table === 'reward_grants' && tbl(table).some((r) => r.rule_key === payload.rule_key && r.profile_id === payload.profile_id)) return { data: null, error: { code: '23505', message: 'duplicate key value' } }
      tbl(table).push({ ...payload })
      return { data: null, error: null }
    },
    async maybeSingle() { return { data: run()[0] ?? null, error: null } },
    then: (resolve: (v: unknown) => unknown) =>
      Promise.resolve(table === 'reward_grants' && mode === 'select' && io.claimsReadFails ? { data: null, error: { message: 'read failed' } } : { data: run(), error: null }).then(resolve),
  }
  return api
}

const finishKey = (p: unknown, j: unknown) => `journey.finish.zaps:${p}:${j}:${SEASON}`
const finishRows = (p: unknown) => tbl('zap_transactions').filter((r) => r.profile_id === p && r.action_type === 'journey_finished')
const agedFinishClaims = (p: unknown) =>
  tbl('reward_grants').filter((r) => r.profile_id === p && String(r.rule_key).startsWith('journey.finish.zaps:') && String(r.granted_at) <= new Date(NOW - 10 * 60_000).toISOString())

async function rpc(fn: string, a: Record<string, unknown>) {
  io.rpcCalls.push({ fn, args: a })
  if (fn === 'claim_season_certificate') return { data: false, error: null }
  if (!io.installed) return { data: null, error: { code: 'PGRST202', message: `Could not find the function public.${fn} in the schema cache` } }
  if (io.failing === fn) return { data: null, error: { code: 'XX000', message: 'injected failure' } }
  if (fn === 'quest_reward_recovery_candidates') {
    if (io.handBack) return { data: io.handBack, error: null }
    const unclaimed = tbl('journey_completions')
      .filter((c) => c.season === a._season && !tbl('reward_grants').some((g) => g.rule_key === finishKey(c.profile_id, c.journey_id)))
      .map((c) => String(c.profile_id))
    const unpaid = tbl('profiles').map((p) => String(p.id)).filter((p) => agedFinishClaims(p).length > finishRows(p).length)
    return { data: [...new Set([...unclaimed, ...unpaid])].slice(0, Math.max(1, Math.min(Number(a._limit), 200))), error: null }
  }
  if (fn === 'settle_journey_finish_purse') {
    const key = finishKey(a._profile, a._journey)
    if (tbl('reward_grants').some((r) => r.rule_key === key)) return { data: { paid: false }, error: null }
    tbl('reward_grants').push({ rule_key: key, profile_id: a._profile, granted_at: new Date(NOW).toISOString() })
    tbl('zap_transactions').push({ profile_id: a._profile, action_type: 'journey_finished', amount: a._amount })
    return { data: { paid: true }, error: null }
  }
  if (fn === 'repair_unpaid_quest_claims') {
    const owed = Number(a._finish_amount) > 0 ? Math.max(0, agedFinishClaims(a._profile).length - finishRows(a._profile).length) : 0
    for (let i = 0; i < owed; i++) tbl('zap_transactions').push({ profile_id: a._profile, action_type: 'journey_finished', amount: a._finish_amount, repair: true })
    return { data: { finish: owed, expression_zaps: 0, expression_gems: 0 }, error: null }
  }
  if (fn === 'grant_store_item_once') return { data: { granted: false }, error: null }
  return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }
}

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => from(t), rpc }) }))
vi.mock('@/lib/seasons', () => ({ getCurrentSeason: async () => (io.season == null ? null : { season_number: io.season }) }))
vi.mock('@/lib/quest/completion', () => ({ evaluateJourneyCompletion: async () => ({ finished: true }) }))
vi.mock('@/lib/quest/completion-read', () => ({ journeysFinishedThisSeason: async () => 1 }))
vi.mock('@/lib/awards/cosmetics', () => ({ grantJourneyBadgeOnCompletion: async () => false, grantStoreItem: async () => false }))
vi.mock('@/lib/circles/social-fuel', () => ({ celebrateInCircleFeed: async () => ({}) }))
vi.mock('@/lib/gems', () => ({ awardGems: async () => ({ awarded: true, amount: 100, capped: false }) }))
vi.mock('@/lib/zaps', () => ({ awardZapsForAction: async () => ({ awarded: true, amount: 75 }), awardZaps: async () => ({ awarded: true }) }))
vi.mock('@/lib/practices', () => ({ retireJourneyPracticeRows: async () => {} }))
vi.mock('@/lib/journeys/grants', () => ({ grantJourneyCompletionGems: async () => 0 }))

import { recoverJourneyRewards } from '@/lib/quest/complete'
import { RECOVERY_MAX_LIMIT, recoveryLimit, runJourneyRewardRecovery } from '@/lib/quest/recovery'

const member = (n: number) => `local-member-${n}`
/** A member whose completion was recorded and whose request then stopped: no claim, no Zaps. */
function interrupted(n: number, at = OLD) {
  tbl('profiles').push({ id: member(n) })
  tbl('journey_completions').push({ profile_id: member(n), journey_id: 'house-journey', season: SEASON, completed_at: at })
}
/** A member the old write order left with a claim and no Zaps behind it. */
function claimedUnpaid(n: number, at = OLD) {
  tbl('profiles').push({ id: member(n) })
  tbl('journey_completions').push({ profile_id: member(n), journey_id: 'house-journey', season: SEASON, completed_at: at })
  tbl('reward_grants').push({ rule_key: finishKey(member(n), 'house-journey'), profile_id: member(n), granted_at: at })
}
const calls = (fn: string) => io.rpcCalls.filter((c) => c.fn === fn)
const run = (opts: Parameters<typeof runJourneyRewardRecovery>[0] = {}) => runJourneyRewardRecovery({ now: () => NOW, ...opts })

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k]
  io.installed = true
  io.failing = null
  io.season = SEASON
  io.rpcCalls = []
  io.claimsReadFails = false
  io.handBack = null
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('one member: recoverJourneyRewards pays an old unpaid claim', () => {
  it('pays a claim the old write order left with no Zaps behind it, once', async () => {
    claimedUnpaid(1)
    expect(await recoverJourneyRewards(member(1))).toBe(1)
    expect(finishRows(member(1))).toHaveLength(1)
    expect(await recoverJourneyRewards(member(1))).toBe(0)
    expect(finishRows(member(1))).toHaveLength(1)
  })

  it('passes the live purse and its daily cap, and 0 when the purse is switched off', async () => {
    claimedUnpaid(1)
    tbl('zap_config').push({ action_type: 'journey_finished', zaps_amount: 90, daily_cap: 2, is_active: true })
    await recoverJourneyRewards(member(1))
    expect(calls('repair_unpaid_quest_claims')[0].args).toEqual({ _profile: member(1), _finish_amount: 90, _finish_daily_cap: 2 })
    store.zap_config = [{ action_type: 'journey_finished', zaps_amount: 90, daily_cap: 2, is_active: false }]
    claimedUnpaid(2)
    expect(await recoverJourneyRewards(member(2))).toBe(0)
    expect(calls('repair_unpaid_quest_claims')[1].args).toMatchObject({ _profile: member(2), _finish_amount: 0 })
    expect(finishRows(member(2))).toHaveLength(0)
  })

  it('a member who was paid is not paid again', async () => {
    claimedUnpaid(1)
    tbl('zap_transactions').push({ profile_id: member(1), action_type: 'journey_finished', amount: 75 })
    expect(await recoverJourneyRewards(member(1))).toBe(0)
    expect(finishRows(member(1))).toHaveLength(1)
  })

  it('before the repair function is installed the old claim still reads as paid, and nothing throws', async () => {
    io.installed = false
    claimedUnpaid(1)
    expect(await recoverJourneyRewards(member(1))).toBe(0)
    expect(finishRows(member(1))).toHaveLength(0)
  })

  it('a repair that fails pays nothing and the next pass can pay', async () => {
    claimedUnpaid(1)
    io.failing = 'repair_unpaid_quest_claims'
    expect(await recoverJourneyRewards(member(1))).toBe(0)
    io.failing = null
    expect(await recoverJourneyRewards(member(1))).toBe(1)
  })
})

describe('the scheduled entry point: runJourneyRewardRecovery', () => {
  it('settles the members the database names, and a second run pays nothing', async () => {
    interrupted(1)
    claimedUnpaid(2)
    tbl('profiles').push({ id: member(3) })
    expect(await run()).toEqual({ checked: 2, repaired: 2, source: 'function', stopped: false })
    expect(finishRows(member(1))).toHaveLength(1)
    expect(finishRows(member(2))).toHaveLength(1)
    expect(await run()).toEqual({ checked: 0, repaired: 0, source: 'function', stopped: false })
    expect(tbl('zap_transactions')).toHaveLength(2)
  })

  it('two runs at the same moment still pay each member once', async () => {
    interrupted(1)
    claimedUnpaid(2)
    const both = await Promise.all([run(), run()])
    expect(both.reduce((n, r) => n + r.repaired, 0)).toBe(2)
    expect(tbl('zap_transactions')).toHaveLength(2)
  })

  it('never settles more members than its limit, and the rest are picked up by the next run', async () => {
    for (let n = 1; n <= 5; n++) interrupted(n)
    expect(await run({ limit: 2 })).toMatchObject({ checked: 2, repaired: 2 })
    expect(calls('quest_reward_recovery_candidates')[0].args).toEqual({ _season: SEASON, _limit: 2 })
    expect(await run({ limit: 2 })).toMatchObject({ checked: 2, repaired: 2 })
    expect(await run({ limit: 2 })).toMatchObject({ checked: 1, repaired: 1 })
    expect(tbl('zap_transactions')).toHaveLength(5)
  })

  it('keeps to its limit even when the database hands back more', async () => {
    for (let n = 1; n <= 4; n++) interrupted(n)
    io.handBack = [1, 2, 3, 4, 1].map(member)
    expect(await run({ limit: 3 })).toMatchObject({ checked: 3 })
    expect(tbl('zap_transactions')).toHaveLength(3)
  })

  it('clamps the limit to 1..200', () => {
    expect([recoveryLimit(undefined), recoveryLimit(0), recoveryLimit(-5), recoveryLimit(7.9), recoveryLimit(100000), recoveryLimit(Number.NaN)]).toEqual([25, 1, 1, 7, RECOVERY_MAX_LIMIT, 25])
  })

  it('stops before the next member once the clock is spent, and says so', async () => {
    for (let n = 1; n <= 4; n++) interrupted(n)
    let asked = 0
    const res = await run({ exhausted: () => ++asked > 2 })
    expect(res).toEqual({ checked: 2, repaired: 2, source: 'function', stopped: true })
    expect(tbl('zap_transactions')).toHaveLength(2)
  })

  it('does nothing outside a season', async () => {
    interrupted(1)
    io.season = null
    expect(await run()).toEqual({ checked: 0, repaired: 0, source: 'none', stopped: false })
    expect(io.rpcCalls).toHaveLength(0)
  })

  it('does nothing when the candidates read fails, and does not throw', async () => {
    interrupted(1)
    io.failing = 'quest_reward_recovery_candidates'
    expect(await run()).toEqual({ checked: 0, repaired: 0, source: 'none', stopped: false })
    expect(tbl('zap_transactions')).toHaveLength(0)
  })

  it('one member whose pass fails does not stop the others', async () => {
    interrupted(1)
    interrupted(2)
    io.failing = 'settle_journey_finish_purse'
    expect(await run()).toMatchObject({ checked: 2, repaired: 0, stopped: false })
  })
})

describe('before the candidates function is installed: the fallback scan', () => {
  beforeEach(() => { io.installed = false })

  it('looks at this season\'s unclaimed completions that are older than the wait, and nobody else', async () => {
    interrupted(1)
    interrupted(2, FRESH)
    claimedUnpaid(3)
    tbl('profiles').push({ id: member(4) })
    tbl('journey_completions').push({ profile_id: member(4), journey_id: 'house-journey', season: SEASON - 1, completed_at: OLD })
    expect(await run()).toEqual({ checked: 1, repaired: 1, source: 'scan', stopped: false })
    // Nothing is installed, so that member's pass ran the app's own claim-then-pay, for them only.
    expect(tbl('reward_grants').map((r) => r.profile_id).sort()).toEqual([member(1), member(3)])
    expect(await run()).toMatchObject({ checked: 0, repaired: 0, source: 'scan' })
  })

  it('keeps to its limit', async () => {
    for (let n = 1; n <= 6; n++) interrupted(n)
    expect(await run({ limit: 2 })).toMatchObject({ checked: 2, source: 'scan' })
  })

  it('looks at nobody when it cannot read the claims', async () => {
    interrupted(1)
    io.claimsReadFails = true
    expect(await run()).toMatchObject({ checked: 0, source: 'scan' })
  })
})
