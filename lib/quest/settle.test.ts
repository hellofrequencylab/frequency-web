import { beforeEach, describe, expect, it, vi } from 'vitest'

// Decision 7: an Expression purse is repaid when its award failed after the mark, and a Trophy
// badge is recovered after an interrupted completion, exactly once.
//
// MOCKED. The admin client is an in-memory fake. Its `rpc` stands in for the three functions of
// supabase/migrations/20270402110100_quest_rewards_settle_once.sql and repeats their rules (one
// purse per member, Journey and season; one badge per member and item; all or nothing). The real
// functions, their locks and a failure injected between their steps are raced by independent
// database sessions in test/local-db/programs_quest_settle.py. What this file proves is the
// TypeScript around them: which path runs when the functions are installed, missing or failing,
// and that the retry branch of a completion now recovers the Trophy.

type Row = Record<string, unknown>
const store: Record<string, Row[]> = {}
const tbl = (t: string): Row[] => (store[t] ??= [])
const MEMBER = 'local-member'
const HOUSE = 'house-journey'
const CREATOR = 'creator-journey'
const SEASON = 3

const io = vi.hoisted(() => ({
  installed: true,
  failNext: null as string | null,
  awardZaps: vi.fn(async () => ({ awarded: true, amount: 50 })),
  awardZapsForAction: vi.fn(async () => ({ awarded: true, amount: 75 })),
  legacyBadge: vi.fn(async () => true),
}))

const UNIQUE: Record<string, string[]> = {
  reward_grants: ['rule_key', 'profile_id'],
  challenge_progress: ['profile_id', 'challenge_id'],
  journey_completions: ['profile_id', 'journey_id', 'season'],
}

function from(table: string) {
  const filters: Array<(r: Row) => boolean> = []
  const match = (r: Row) => filters.every((f) => f(r))
  const done = (result: { data: unknown; error: unknown }) => {
    const t: Record<string, unknown> = { select: () => t, then: (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve) }
    return t
  }
  let mode: 'select' | 'update' | 'delete' = 'select'
  let patch: Row = {}
  const run = () => {
    const hit = tbl(table).filter(match)
    if (mode === 'update') for (const r of hit) Object.assign(r, patch)
    if (mode === 'delete') store[table] = tbl(table).filter((r) => !match(r))
    return hit.map((r) => ({ ...r }))
  }
  const api: Record<string, unknown> = {
    select: () => api,
    limit: () => api,
    eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return api },
    is: (c: string, v: unknown) => { filters.push((r) => (v === null ? r[c] == null : r[c] === v)); return api },
    in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return api },
    async maybeSingle() { return { data: run()[0] ?? null, error: null } },
    insert: (payload: Row) => {
      const keys = UNIQUE[table]
      if (keys && tbl(table).some((r) => keys.every((k) => r[k] === payload[k]))) return done({ data: null, error: { code: '23505', message: 'duplicate key value' } })
      const row = { id: `${table}-${tbl(table).length + 1}`, ...payload }
      tbl(table).push(row)
      return done({ data: [{ id: row.id }], error: null })
    },
    upsert: (payload: Row, opts?: { onConflict?: string }) => {
      const keys = (opts?.onConflict ?? '').split(',').map((k) => k.trim()).filter(Boolean)
      if (tbl(table).some((r) => keys.every((k) => r[k] === payload[k]))) return done({ data: [], error: null })
      const row = { id: `${table}-${tbl(table).length + 1}`, ...payload }
      tbl(table).push(row)
      return done({ data: [{ id: row.id }], error: null })
    },
    update: (payload: Row) => { mode = 'update'; patch = payload; return api },
    delete: () => { mode = 'delete'; return api },
    then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: run(), error: null }).then(resolve),
  }
  return api
}

/** The three database functions, with the rules the SQL enforces. One call is one transaction. */
async function rpc(fn: string, a: Record<string, unknown>) {
  if (fn === 'claim_season_certificate') return { data: false, error: null }
  if (!io.installed) return { data: null, error: { code: 'PGRST202', message: `Could not find the function public.${fn} in the schema cache` } }
  if (io.failNext === fn) { io.failNext = null; return { data: null, error: { code: 'XX000', message: 'injected failure' } } }
  await Promise.resolve()
  if (fn === 'settle_expression_purse') {
    const row = tbl('challenge_progress').find((r) => r.profile_id === a._profile && r.challenge_id === a._challenge)
    const marked = !row?.completed_at
    if (row) row.completed_at ??= 'now'
    else tbl('challenge_progress').push({ profile_id: a._profile, challenge_id: a._challenge, completed_at: 'now' })
    const keys = ['circle', 'online'].map((m) => `expression.${m}:${a._profile}:${a._journey}:${a._season}`)
    if (tbl('reward_grants').some((r) => keys.includes(String(r.rule_key)))) return { data: { marked, zaps: 0, gems: 0 }, error: null }
    const circle = a._mode === 'circle'
    tbl('reward_grants').push({ rule_key: keys[circle ? 0 : 1], profile_id: a._profile })
    tbl(circle ? 'zap_transactions' : 'gem_transactions').push({ profile_id: a._profile, action_type: 'expression_challenge', amount: circle ? a._zaps : a._gems })
    return { data: { marked, zaps: circle ? a._zaps : 0, gems: circle ? 0 : a._gems }, error: null }
  }
  if (fn === 'settle_journey_finish_purse') {
    const key = `journey.finish.zaps:${a._profile}:${a._journey}:${a._season}`
    if (!tbl('journey_completions').some((r) => r.profile_id === a._profile && r.journey_id === a._journey && r.season === a._season)) return { data: { paid: false }, error: null }
    if (tbl('reward_grants').some((r) => r.rule_key === key)) return { data: { paid: false }, error: null }
    tbl('reward_grants').push({ rule_key: key, profile_id: a._profile })
    tbl('zap_transactions').push({ profile_id: a._profile, action_type: 'journey_finished', amount: a._amount })
    return { data: { paid: true }, error: null }
  }
  if (fn === 'grant_store_item_once') {
    const item = tbl('store_items').find((r) => r.slug === a._slug)
    if (!item || tbl('store_redemptions').some((r) => r.profile_id === a._profile && r.item_id === item.id)) return { data: { granted: false }, error: null }
    tbl('store_redemptions').push({ profile_id: a._profile, item_id: item.id })
    return { data: { granted: true }, error: null }
  }
  return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }
}

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => from(t), rpc }) }))
vi.mock('@/lib/seasons', () => ({ getCurrentSeason: async () => ({ season_number: SEASON }) }))
vi.mock('@/lib/quest/completion', () => ({ evaluateJourneyCompletion: async () => ({ finished: true }) }))
vi.mock('@/lib/quest/completion-read', () => ({
  journeysFinishedThisSeason: async (p: string) => tbl('journey_completions').filter((r) => r.profile_id === p && r.season === SEASON).length,
}))
vi.mock('@/lib/awards/cosmetics', () => ({ grantJourneyBadgeOnCompletion: io.legacyBadge, grantStoreItem: async () => false }))
vi.mock('@/lib/circles/social-fuel', () => ({ celebrateInCircleFeed: async () => ({}) }))
vi.mock('@/lib/gems', () => ({ awardGems: async () => ({ awarded: true, amount: 100, capped: false }) }))
vi.mock('@/lib/zaps', () => ({ awardZapsForAction: io.awardZapsForAction, awardZaps: io.awardZaps }))
vi.mock('@/lib/practices', () => ({ retireJourneyPracticeRows: async () => {} }))
vi.mock('@/lib/journeys/grants', () => ({ grantJourneyCompletionGems: async () => 0 }))

import { completeExpressionChallenge } from '@/lib/quest/expression'
import { recoverJourneyRewards, tryCompleteJourney } from '@/lib/quest/complete'

const purses = () => [...tbl('zap_transactions'), ...tbl('gem_transactions')].filter((r) => r.action_type === 'expression_challenge')
const finishPurses = (journey?: string) =>
  tbl('reward_grants').filter((r) => String(r.rule_key).startsWith('journey.finish.zaps:') && (!journey || String(r.rule_key).includes(journey)))
const badges = () => tbl('store_redemptions').filter((r) => r.item_id === 'badge-mind')

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k]
  store.profiles = [{ id: MEMBER, current_season_rank: 'ghost', lifetime_rank: 'ghost', handle: null }]
  store.season_challenges = [{ id: 'express', journey_id: HOUSE, season: SEASON }]
  store.journey_enrollments = [
    { id: 'e1', profile_id: MEMBER, plan_id: HOUSE, completed_at: null },
    { id: 'e2', profile_id: MEMBER, plan_id: CREATOR, completed_at: null },
  ]
  store.journey_plan_items = [{ plan_id: HOUSE, domain_id: 'p-mind' }, { plan_id: CREATOR, domain_id: 'p-mind' }]
  store.pillars = [{ id: 'p-mind', slug: 'mind' }]
  store.store_items = [{ id: 'badge-mind', slug: 'journey-badge-mind' }]
  io.installed = true
  io.failNext = null
  for (const fn of [io.awardZaps, io.awardZapsForAction, io.legacyBadge]) fn.mockClear()
  io.awardZaps.mockResolvedValue({ awarded: true, amount: 50 })
  io.awardZapsForAction.mockResolvedValue({ awarded: true, amount: 75 })
})

describe('the Expression purse, with the settle function installed', () => {
  it('repays a purse whose award failed after the mark, once, whatever mode the retries use', async () => {
    // The state the old path left: marked done, claim released, nothing in the ledger.
    tbl('challenge_progress').push({ id: 'cp1', profile_id: MEMBER, challenge_id: 'express', completed_at: 'earlier' })
    const results = await Promise.all([
      completeExpressionChallenge(MEMBER, HOUSE, { mode: 'online' }),
      completeExpressionChallenge(MEMBER, HOUSE, { mode: 'circle' }),
    ])
    await completeExpressionChallenge(MEMBER, HOUSE, { mode: 'circle' })
    expect(purses()).toHaveLength(1)
    expect(results.filter((r) => r.zaps + r.gems > 0)).toHaveLength(1)
    expect(io.awardZaps).not.toHaveBeenCalled() // the app wrote no ledger row of its own
  })

  it('marks nothing and pays nothing when the function fails, tells the member, and pays on the retry', async () => {
    io.failNext = 'settle_expression_purse'
    const failed = await completeExpressionChallenge(MEMBER, HOUSE, { mode: 'circle' })
    expect(failed).toMatchObject({ ok: false, found: true, zaps: 0, gems: 0 })
    expect(tbl('challenge_progress')).toHaveLength(0)
    expect(purses()).toHaveLength(0)
    expect(tbl('reward_grants')).toHaveLength(0)
    const retried = await completeExpressionChallenge(MEMBER, HOUSE, { mode: 'circle' })
    expect(retried).toMatchObject({ ok: true, zaps: 50, gems: 0 })
    expect(purses()).toHaveLength(1)
  })

  it('still refuses a member who is not on the Journey before anything is written', async () => {
    store.journey_enrollments = []
    expect(await completeExpressionChallenge(MEMBER, HOUSE, { mode: 'circle' })).toMatchObject({ ok: false, found: true })
    expect(tbl('challenge_progress')).toHaveLength(0)
  })
})

describe('a completion that stopped part way, with the settle functions installed', () => {
  it('pays one purse and mints one Trophy badge when two retries arrive together, for a house and a creator Journey', async () => {
    for (const journey of [HOUSE, CREATOR]) {
      tbl('journey_completions').push({ id: `c-${journey}`, profile_id: MEMBER, journey_id: journey, season: SEASON }) // the request then died
      const res = await Promise.all([tryCompleteJourney(MEMBER, journey), tryCompleteJourney(MEMBER, journey)])
      await tryCompleteJourney(MEMBER, journey)
      expect(res.filter((r) => r.zaps)).toHaveLength(1)
      expect(finishPurses(journey)).toHaveLength(1)
    }
    expect(tbl('journey_completions')).toHaveLength(2) // each advances The Quest once
    expect(tbl('zap_transactions').filter((r) => r.action_type === 'journey_finished')).toHaveLength(2)
    expect(badges()).toHaveLength(1) // one Pillar, one badge
    expect(io.awardZapsForAction).not.toHaveBeenCalled()
    expect(io.legacyBadge).not.toHaveBeenCalled()
    expect(tbl('profiles')[0].current_season_rank).toBe('adept')
  })

  it('a purse call that fails claims nothing, so the next retry pays', async () => {
    tbl('journey_completions').push({ id: 'c1', profile_id: MEMBER, journey_id: HOUSE, season: SEASON })
    io.failNext = 'settle_journey_finish_purse'
    expect((await tryCompleteJourney(MEMBER, HOUSE)).zaps).toBeUndefined()
    expect(finishPurses()).toHaveLength(0)
    expect((await tryCompleteJourney(MEMBER, HOUSE)).zaps).toBe(75)
    expect(finishPurses()).toHaveLength(1)
  })

  it('the recovery pass finishes every recorded completion of the season once', async () => {
    tbl('journey_completions').push({ id: 'c1', profile_id: MEMBER, journey_id: HOUSE, season: SEASON }, { id: 'c2', profile_id: MEMBER, journey_id: CREATOR, season: SEASON })
    tbl('journey_completions').push({ id: 'c0', profile_id: MEMBER, journey_id: 'last-season', season: SEASON - 1 })
    expect(await recoverJourneyRewards(MEMBER)).toBe(2)
    expect(await recoverJourneyRewards(MEMBER)).toBe(0)
    expect(finishPurses()).toHaveLength(2)
    expect(badges()).toHaveLength(1)
  })

  it('a fresh completion mints its badge through the locked grant, not the old read-then-insert', async () => {
    expect(await tryCompleteJourney(MEMBER, HOUSE)).toMatchObject({ completed: true, zaps: 75 })
    expect(badges()).toHaveLength(1)
    expect(io.legacyBadge).not.toHaveBeenCalled()
  })
})

describe('before the migration is applied (functions not installed)', () => {
  beforeEach(() => { io.installed = false })

  it('the Expression Challenge runs its old path and pays one purse', async () => {
    const res = await completeExpressionChallenge(MEMBER, HOUSE, { mode: 'circle' })
    expect(res).toMatchObject({ ok: true, zaps: 50 })
    expect(io.awardZaps).toHaveBeenCalledTimes(1)
    expect(tbl('reward_grants').filter((r) => String(r.rule_key).startsWith('expression.circle:'))).toHaveLength(1)
  })

  it('a completion runs its old path, and a retry does not repeat the unlocked badge grant', async () => {
    expect(await tryCompleteJourney(MEMBER, HOUSE)).toMatchObject({ completed: true })
    expect(io.awardZapsForAction).toHaveBeenCalledTimes(1)
    expect(io.legacyBadge).toHaveBeenCalledTimes(1)
    await tryCompleteJourney(MEMBER, HOUSE)
    expect(io.legacyBadge).toHaveBeenCalledTimes(1)
    expect(finishPurses()).toHaveLength(1)
  })
})
