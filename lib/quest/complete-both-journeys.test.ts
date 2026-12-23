import { beforeEach, describe, expect, it, vi } from 'vitest'

// The Programs acceptance test: a Frequency (house) Journey and a creator (independent) Journey
// both advance The Quest, and each reward lands exactly once: on a retry, from two clients at the
// same moment, and after a completion that stopped part way.
//
// MOCKED. The admin client is an in-memory fake that enforces the two unique keys the real tables
// carry: journey_completions (profile_id, journey_id, season) and reward_grants (rule_key,
// profile_id). The real constraints, raced by independent database sessions, are proven in
// test/local-db/programs_quest_rewards.py. Eligibility is faked as "finished" here; the day and
// window rules have their own tests (completion-support.test.ts, creator-window-clock.test.ts).

type Row = Record<string, unknown>
const store: Record<string, Row[]> = {}
const tbl = (t: string): Row[] => (store[t] ??= [])

const MEMBER = 'local-member'
const HOUSE = 'house-journey' // official season Journey, run by Frequency
const CREATOR = 'creator-journey' // a member-built Journey, approved to count toward rank
const SEASON = 3

const io = vi.hoisted(() => ({
  awardZapsForAction: vi.fn(async () => ({ awarded: true, amount: 75 })),
  awardGems: vi.fn(async () => ({ awarded: true, amount: 100, capped: false })),
  badge: vi.fn(async () => true),
  storeItem: vi.fn(async () => true),
  certificateRpc: vi.fn(),
  celebrate: vi.fn(async () => ({})),
}))

function from(table: string) {
  const filters: Array<[string, unknown]> = []
  const match = (r: Row) => filters.every(([c, v]) => (v === null ? r[c] == null : r[c] === v))
  const done = (result: { data: unknown; error: unknown; count?: number }) => {
    const t: Record<string, unknown> = {
      select: () => t,
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve),
    }
    return t
  }
  const unique: Record<string, string[]> = {
    reward_grants: ['rule_key', 'profile_id'],
    journey_completions: ['profile_id', 'journey_id', 'season'],
    user_achievements: ['profile_id', 'achievement_id'],
  }
  const api: Record<string, unknown> = {
    select: () => api,
    eq: (c: string, v: unknown) => { filters.push([c, v]); return api },
    is: (c: string, v: unknown) => { filters.push([c, v]); return api },
    async maybeSingle() { return { data: tbl(table).filter(match)[0] ?? null, error: null } },
    insert: (payload: Row) => {
      const keys = unique[table]
      if (keys && tbl(table).some((r) => keys.every((k) => r[k] === payload[k]))) {
        return done({ data: null, error: { code: '23505', message: 'duplicate key value' } })
      }
      tbl(table).push({ ...payload })
      return done({ data: null, error: null })
    },
    upsert: (payload: Row, opts?: { onConflict?: string }) => {
      const keys = (opts?.onConflict ?? '').split(',').map((k) => k.trim()).filter(Boolean)
      if (tbl(table).some((r) => keys.every((k) => r[k] === payload[k]))) return done({ data: [], error: null })
      const row = { id: `${table}-${tbl(table).length + 1}`, ...payload }
      tbl(table).push(row)
      return done({ data: [{ id: row.id }], error: null })
    },
    update: (payload: Row) => {
      const chain: Record<string, unknown> = {
        eq: (c: string, v: unknown) => { filters.push([c, v]); return chain },
        is: (c: string, v: unknown) => { filters.push([c, v]); return chain },
        then: (resolve: (v: unknown) => unknown) => {
          for (const r of tbl(table)) if (match(r)) Object.assign(r, payload)
          return Promise.resolve({ data: null, error: null }).then(resolve)
        },
      }
      return chain
    },
    delete: () => {
      const chain: Record<string, unknown> = {
        eq: (c: string, v: unknown) => { filters.push([c, v]); return chain },
        then: (resolve: (v: unknown) => unknown) => {
          store[table] = tbl(table).filter((r) => !match(r))
          return Promise.resolve({ data: null, error: null }).then(resolve)
        },
      }
      return chain
    },
    then: (resolve: (v: unknown) => unknown) =>
      Promise.resolve({ data: tbl(table).filter(match), error: null }).then(resolve),
  }
  return api
}

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: (t: string) => from(t), rpc: io.certificateRpc }),
}))
vi.mock('@/lib/seasons', () => ({ getCurrentSeason: async () => ({ season_number: SEASON }) }))
vi.mock('@/lib/quest/completion', () => ({ evaluateJourneyCompletion: async () => ({ finished: true }) }))
vi.mock('@/lib/quest/completion-read', () => ({
  journeysFinishedThisSeason: async (profileId: string) =>
    tbl('journey_completions').filter((r) => r.profile_id === profileId && r.season === SEASON).length,
}))
vi.mock('@/lib/awards/cosmetics', () => ({ grantJourneyBadgeOnCompletion: io.badge, grantStoreItem: io.storeItem }))
vi.mock('@/lib/circles/social-fuel', () => ({ celebrateInCircleFeed: io.celebrate }))
vi.mock('@/lib/gems', () => ({ awardGems: io.awardGems }))
vi.mock('@/lib/zaps', () => ({ awardZapsForAction: io.awardZapsForAction, awardZaps: vi.fn() }))
vi.mock('@/lib/practices', () => ({ retireJourneyPracticeRows: async () => {} }))

import { tryCompleteJourney } from '@/lib/quest/complete'

const completions = (journey?: string) => tbl('journey_completions').filter((r) => !journey || r.journey_id === journey)
const purse = (journey: string) => tbl('reward_grants').filter((r) => r.rule_key === `journey.finish.zaps:${MEMBER}:${journey}:${SEASON}`)
const finishGems = (journey: string) => tbl('reward_grants').filter((r) => r.rule_key === `journey.finish.gems:${journey}`)
const gemLedger = () => tbl('gem_transactions').filter((r) => r.action_type === 'journey_reward')
const rank = () => tbl('profiles')[0].current_season_rank

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k]
  store.profiles = [{ id: MEMBER, current_season_rank: 'ghost', lifetime_rank: 'ghost', handle: null }]
  store.journey_plans = [
    { id: HOUSE, title: 'House Journey', completion_gems: 20, official: true },
    { id: CREATOR, title: 'Creator Journey', completion_gems: 15, official: false },
  ]
  store.journey_enrollments = [
    { profile_id: MEMBER, plan_id: HOUSE, completed_at: null },
    { profile_id: MEMBER, plan_id: CREATOR, completed_at: null },
  ]
  for (const fn of Object.values(io)) fn.mockClear()
  io.awardZapsForAction.mockResolvedValue({ awarded: true, amount: 75 })
  // The season Certificate claim: true for exactly one call once three Journeys are finished.
  io.certificateRpc.mockImplementation(async (_fn: string, args: { p_profile_id: string; p_season: number }) => {
    const finished = tbl('journey_completions').filter((r) => r.profile_id === args.p_profile_id && r.season === args.p_season).length
    if (finished < 3) return { data: false, error: null }
    const key = `certificate:${args.p_season}`
    if (tbl('reward_grants').some((r) => r.rule_key === key && r.profile_id === args.p_profile_id)) return { data: false, error: null }
    tbl('reward_grants').push({ rule_key: key, profile_id: args.p_profile_id, reward_kind: 'gems', amount: 100 })
    return { data: true, error: null }
  })
})

describe.each([
  ['a Frequency (house) Journey', HOUSE, 20],
  ['a creator (independent) Journey', CREATOR, 15],
])('%s advances The Quest and pays each reward once', (_name, journey, gems) => {
  it('records one completion, one Zap purse, the Journey’s own Gems, a Trophy and the first rank', async () => {
    const result = await tryCompleteJourney(MEMBER, journey)
    expect(result).toMatchObject({ completed: true, rank: 'initiate', zaps: 75, gems })
    expect(completions(journey)).toHaveLength(1)
    expect(purse(journey)).toHaveLength(1)
    expect(io.awardZapsForAction).toHaveBeenCalledTimes(1)
    expect(finishGems(journey)).toHaveLength(1)
    expect(gemLedger()).toEqual([expect.objectContaining({ profile_id: MEMBER, amount: gems })])
    expect(io.badge).toHaveBeenCalledTimes(1)
    expect(rank()).toBe('initiate')
    expect(tbl('journey_enrollments').find((r) => r.plan_id === journey)?.completed_at).toBeTruthy()
  })

  it('pays nothing more when the same completion is retried three times', async () => {
    await tryCompleteJourney(MEMBER, journey)
    for (let i = 0; i < 3; i += 1) {
      expect(await tryCompleteJourney(MEMBER, journey)).toEqual({ completed: false, alreadyDone: true })
    }
    expect(completions(journey)).toHaveLength(1)
    expect(io.awardZapsForAction).toHaveBeenCalledTimes(1)
    expect(gemLedger()).toHaveLength(1)
    expect(io.badge).toHaveBeenCalledTimes(1)
    expect(rank()).toBe('initiate')
  })

  it('pays once when two clients complete it at the same moment', async () => {
    const results = await Promise.all([tryCompleteJourney(MEMBER, journey), tryCompleteJourney(MEMBER, journey)])
    expect(results.filter((r) => r.completed)).toHaveLength(1)
    expect(results.filter((r) => r.alreadyDone)).toHaveLength(1)
    expect(completions(journey)).toHaveLength(1)
    expect(purse(journey)).toHaveLength(1)
    expect(io.awardZapsForAction).toHaveBeenCalledTimes(1)
    expect(finishGems(journey)).toHaveLength(1)
    expect(gemLedger()).toHaveLength(1)
    expect(io.badge).toHaveBeenCalledTimes(1)
    expect(rank()).toBe('initiate')
  })

  it('finishes the rewards of a completion that stopped after its record was written', async () => {
    // The first request wrote the completion and then died: no purse, no Gems, no rank.
    tbl('journey_completions').push({ id: 'left-behind', profile_id: MEMBER, journey_id: journey, season: SEASON })
    expect(await tryCompleteJourney(MEMBER, journey)).toEqual({ completed: false, alreadyDone: true, zaps: 75, gems, certificate: false })
    expect(io.awardZapsForAction).toHaveBeenCalledTimes(1)
    expect(rank()).toBe('initiate')
    expect(gemLedger()).toEqual([expect.objectContaining({ amount: gems })])
    // A further retry finds everything paid and adds nothing.
    expect(await tryCompleteJourney(MEMBER, journey)).toEqual({ completed: false, alreadyDone: true })
    expect(io.awardZapsForAction).toHaveBeenCalledTimes(1)
    expect(gemLedger()).toHaveLength(1)
    expect(completions(journey)).toHaveLength(1)
  })
})

describe('both kinds of Journey count toward the same season rank', () => {
  it('raises the member to the second rank after a house and a creator Journey, in either order', async () => {
    await tryCompleteJourney(MEMBER, CREATOR)
    expect(rank()).toBe('initiate')
    expect(await tryCompleteJourney(MEMBER, HOUSE)).toMatchObject({ completed: true, rank: 'adept' })
    expect(rank()).toBe('adept')
    expect(completions()).toHaveLength(2)
    expect(io.awardZapsForAction).toHaveBeenCalledTimes(2)
    expect(gemLedger().map((r) => r.amount).sort()).toEqual([15, 20])
  })

  it('pays each Journey once when both finish at the same moment, with a retry of each', async () => {
    await Promise.all([
      tryCompleteJourney(MEMBER, HOUSE), tryCompleteJourney(MEMBER, CREATOR),
      tryCompleteJourney(MEMBER, HOUSE), tryCompleteJourney(MEMBER, CREATOR),
    ])
    expect(completions(HOUSE)).toHaveLength(1)
    expect(completions(CREATOR)).toHaveLength(1)
    expect(purse(HOUSE)).toHaveLength(1)
    expect(purse(CREATOR)).toHaveLength(1)
    expect(io.awardZapsForAction).toHaveBeenCalledTimes(2)
    expect(gemLedger()).toHaveLength(2)
    expect(rank()).toBe('adept')
  })

  it('never lowers a rank already reached', async () => {
    tbl('profiles')[0].current_season_rank = 'master'
    tbl('profiles')[0].lifetime_rank = 'master'
    await tryCompleteJourney(MEMBER, CREATOR)
    expect(rank()).toBe('master')
  })

  it('grants the season Certificate once, on the third Journey, and not again on a retry', async () => {
    store.journey_plans.push({ id: 'third', title: 'Third', completion_gems: 0, official: true })
    await tryCompleteJourney(MEMBER, HOUSE)
    await tryCompleteJourney(MEMBER, CREATOR)
    expect(io.awardGems).not.toHaveBeenCalled()
    const [a, b] = await Promise.all([tryCompleteJourney(MEMBER, 'third'), tryCompleteJourney(MEMBER, 'third')])
    expect([a.certificate, b.certificate].filter(Boolean)).toHaveLength(1)
    await tryCompleteJourney(MEMBER, 'third')
    await tryCompleteJourney(MEMBER, HOUSE)
    expect(io.awardGems).toHaveBeenCalledTimes(1)
    expect(io.awardGems).toHaveBeenCalledWith(MEMBER, 'certificate_bonus', 100, expect.anything())
    expect(rank()).toBe('master')
  })

  it('finishes a third-Journey completion that stopped early, Certificate included', async () => {
    store.journey_plans.push({ id: 'third', title: 'Third', completion_gems: 0, official: true })
    await tryCompleteJourney(MEMBER, HOUSE)
    await tryCompleteJourney(MEMBER, CREATOR)
    tbl('journey_completions').push({ id: 'left-behind', profile_id: MEMBER, journey_id: 'third', season: SEASON })
    await tryCompleteJourney(MEMBER, 'third')
    expect(rank()).toBe('master')
    expect(io.awardGems).toHaveBeenCalledTimes(1)
    await tryCompleteJourney(MEMBER, 'third')
    expect(io.awardGems).toHaveBeenCalledTimes(1)
  })

  it('leaves a failed Zap award unclaimed so the next attempt pays it, once', async () => {
    io.awardZapsForAction.mockResolvedValueOnce({ awarded: false, amount: 0 })
    await tryCompleteJourney(MEMBER, HOUSE)
    expect(purse(HOUSE)).toHaveLength(0)
    expect(gemLedger()).toHaveLength(1) // the Journey's own Gems were not held back by the failed purse
    await tryCompleteJourney(MEMBER, HOUSE)
    await tryCompleteJourney(MEMBER, HOUSE)
    expect(purse(HOUSE)).toHaveLength(1)
    expect(io.awardZapsForAction).toHaveBeenCalledTimes(2) // one failed, one paid
    expect(gemLedger()).toHaveLength(1)
  })
})
