import { beforeEach, describe, expect, it, vi } from 'vitest'

// The Expression Challenge pays one purse for one act: 50 Zaps at a Circle or 30 Gems online.
// "Already done" was read before the write, and each mode claims its own reward key, so two
// submits at the same moment in different modes were both first and both paid.
//
// MOCKED: an in-memory admin client that enforces the unique keys the real tables carry,
// challenge_progress (profile_id, challenge_id) and reward_grants (rule_key, profile_id), and
// applies a conditional update only to rows that still match. The real constraint is raced by
// independent database sessions in test/local-db/programs_quest_rewards.py.

type Row = Record<string, unknown>
const store: Record<string, Row[]> = {}
const tbl = (t: string): Row[] => (store[t] ??= [])
const MEMBER = 'local-member'
const JOURNEY = 'house-journey'

const io = vi.hoisted(() => ({
  awardZaps: vi.fn(async () => ({ awarded: true, amount: 50 })),
  tryCompleteJourney: vi.fn(async () => ({ completed: false })),
}))

const UNIQUE: Record<string, string[]> = {
  reward_grants: ['rule_key', 'profile_id'],
  challenge_progress: ['profile_id', 'challenge_id'],
}

function from(table: string) {
  const filters: Array<[string, unknown]> = []
  const match = (r: Row) => filters.every(([c, v]) => (v === null ? r[c] == null : r[c] === v))
  const settled = (result: { data: unknown; error: unknown }) => {
    const t: Record<string, unknown> = {
      select: () => t,
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve),
    }
    return t
  }
  const api: Record<string, unknown> = {
    select: () => api,
    eq: (c: string, v: unknown) => { filters.push([c, v]); return api },
    limit: () => api,
    async maybeSingle() {
      const row = tbl(table).filter(match)[0]
      return { data: row ? { ...row } : null, error: null } // a snapshot, as a real read is
    },
    insert: (payload: Row) => {
      const keys = UNIQUE[table]
      if (keys && tbl(table).some((r) => keys.every((k) => r[k] === payload[k]))) {
        return settled({ data: null, error: { code: '23505', message: 'duplicate key value' } })
      }
      const row = { id: `${table}-${tbl(table).length + 1}`, ...payload }
      tbl(table).push(row)
      return settled({ data: [{ id: row.id }], error: null })
    },
    update: (payload: Row) => {
      let changed: Row[] | null = null
      const run = () => {
        if (!changed) {
          changed = tbl(table).filter(match)
          for (const r of changed) Object.assign(r, payload)
        }
        return changed.map((r) => ({ id: r.id }))
      }
      const chain: Record<string, unknown> = {
        eq: (c: string, v: unknown) => { filters.push([c, v]); return chain },
        is: (c: string, v: unknown) => { filters.push([c, v]); return chain },
        select: () => chain,
        then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: run(), error: null }).then(resolve),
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
  }
  return api
}

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => from(t) }) }))
vi.mock('@/lib/seasons', () => ({ getCurrentSeason: async () => ({ season_number: 1 }) }))
vi.mock('@/lib/zaps', () => ({ awardZaps: io.awardZaps }))
vi.mock('@/lib/quest/complete', () => ({ tryCompleteJourney: io.tryCompleteJourney }))

import { completeExpressionChallenge } from '@/lib/quest/expression'

const gemPurses = () => tbl('gem_transactions').length
const zapPurses = () => io.awardZaps.mock.calls.length
const done = () => tbl('challenge_progress').filter((r) => r.completed_at)

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k]
  store.season_challenges = [{ id: 'expression', journey_id: JOURNEY, season: 1 }]
  store.journey_enrollments = [{ id: 'seat', profile_id: MEMBER, plan_id: JOURNEY }]
  io.awardZaps.mockClear()
  io.awardZaps.mockResolvedValue({ awarded: true, amount: 50 })
  io.tryCompleteJourney.mockClear()
})

describe('one Expression Challenge pays one purse', () => {
  it('pays once when two clients submit different modes at the same moment', async () => {
    const results = await Promise.all([
      completeExpressionChallenge(MEMBER, JOURNEY, { mode: 'circle' }),
      completeExpressionChallenge(MEMBER, JOURNEY, { mode: 'online' }),
    ])
    expect(zapPurses() + gemPurses()).toBe(1)
    expect(tbl('reward_grants')).toHaveLength(1)
    expect(done()).toHaveLength(1)
    expect(results.every((r) => r.ok)).toBe(true)
    expect(results.filter((r) => r.zaps > 0 || r.gems > 0)).toHaveLength(1)
  })

  it('pays once when two clients submit the same mode at the same moment', async () => {
    await Promise.all([
      completeExpressionChallenge(MEMBER, JOURNEY, { mode: 'online' }),
      completeExpressionChallenge(MEMBER, JOURNEY, { mode: 'online' }),
    ])
    expect(gemPurses()).toBe(1)
    expect(zapPurses()).toBe(0)
  })

  it('pays once when a progress row already existed and two modes arrive together', async () => {
    tbl('challenge_progress').push({ id: 'counter', profile_id: MEMBER, challenge_id: 'expression', completed_at: null })
    await Promise.all([
      completeExpressionChallenge(MEMBER, JOURNEY, { mode: 'online' }),
      completeExpressionChallenge(MEMBER, JOURNEY, { mode: 'circle' }),
    ])
    expect(zapPurses() + gemPurses()).toBe(1)
    expect(done()).toHaveLength(1)
  })

  it('pays nothing more when the member submits again in the other mode', async () => {
    expect(await completeExpressionChallenge(MEMBER, JOURNEY, { mode: 'circle' })).toMatchObject({ ok: true, zaps: 50, gems: 0 })
    expect(await completeExpressionChallenge(MEMBER, JOURNEY, { mode: 'online' })).toMatchObject({ ok: true, zaps: 0, gems: 0 })
    expect(await completeExpressionChallenge(MEMBER, JOURNEY, { mode: 'circle' })).toMatchObject({ ok: true, zaps: 0, gems: 0 })
    expect(zapPurses()).toBe(1)
    expect(gemPurses()).toBe(0)
  })

  it('still rechecks the Journey on every submit, so a late finish is not missed', async () => {
    await completeExpressionChallenge(MEMBER, JOURNEY, { mode: 'online' })
    await completeExpressionChallenge(MEMBER, JOURNEY, { mode: 'online' })
    expect(io.tryCompleteJourney).toHaveBeenCalledTimes(2)
  })
})
