// FH-031U: the reward list on the player's own Trail page. Which button shows follows the database's
// own eligibility rule, a failed read shows nothing, and another player's run reads as nothing.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
let tables: Record<string, Row[]> = {}
let failing: string | null = null

function builder(table: string) {
  let filter = (r: Row) => !!r
  const q: Record<string, unknown> = {}
  const run = () => (failing === table ? { data: null, error: { message: 'down' } } : { data: (tables[table] ?? []).filter(filter).map((r) => ({ ...r })), error: null })
  Object.assign(q, {
    select: () => q,
    order: () => q,
    eq: (col: string, val: unknown) => { const prev = filter; filter = (r) => prev(r) && r[col] === val; return q },
    maybeSingle: async () => { const out = run(); return { data: out.data?.[0] ?? null, error: out.error } },
    then: (res: (v: unknown) => unknown) => res(run()),
  })
  return q
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => builder(t) }) }))

const reward = (id: string, over: Row = {}) => ({ id, hunt_id: 'h1', version_id: 'v1', reward_key: id, title: `Reward ${id}`, eligibility: { run_state: 'completed' }, stock: null, granted_count: 0, retired_at: null, ...over })

beforeEach(() => {
  vi.stubEnv('HUNTS_ENABLED', '1')
  vi.stubEnv('HUNTS_CLAIMS_ENABLED', '1')
  vi.stubEnv('HUNTS_REWARDS_ENABLED', '1')
  failing = null
  tables = {
    hunt_runs: [{ id: 'r1', hunt_id: 'h1', version_id: 'v1', state: 'active', subject_profile_id: 'me' }],
    hunt_rewards: [
      reward('finisher'),
      reward('stop-one', { eligibility: { missions: ['a'] } }),
      reward('both', { eligibility: { missions: ['a', 'b'] } }),
      reward('gone', { eligibility: { missions: ['a'] }, stock: 2, granted_count: 2 }),
      reward('retired', { eligibility: { missions: ['a'] }, retired_at: '2026-11-01T00:00:00Z' }),
      reward('kept', { retired_at: '2026-11-01T00:00:00Z' }),
      reward('other-edition', { version_id: 'v2', eligibility: { missions: ['a'] } }),
    ],
    hunt_reward_grants: [{ id: 'g1', run_id: 'r1', reward_id: 'kept', state: 'granted' }],
    hunt_progress: [{ run_id: 'r1', mission_key: 'a', disposition: 'credited' }, { run_id: 'r1', mission_key: 'b', disposition: 'reversed' }],
  }
})
afterEach(() => vi.unstubAllEnvs())

const lib = () => import('./reward-list')

describe('loadRunRewards', () => {
  it('says where the run stands on each reward of its own edition', async () => {
    const { loadRunRewards } = await lib()
    expect(await loadRunRewards('r1', 'me')).toEqual([
      { key: 'finisher', title: 'Reward finisher', state: 'locked' },
      { key: 'stop-one', title: 'Reward stop-one', state: 'ready' },
      { key: 'both', title: 'Reward both', state: 'locked' },
      { key: 'gone', title: 'Reward gone', state: 'none_left' },
      { key: 'kept', title: 'Reward kept', state: 'held', grantId: 'g1' },
    ])
  })

  it('opens the completion reward once the run is finished', async () => {
    const { loadRunRewards } = await lib()
    tables.hunt_runs[0].state = 'completed'
    expect((await loadRunRewards('r1', 'me'))?.find((r) => r.key === 'finisher')?.state).toBe('ready')
  })

  it('stops offering a hand-over code once the reward was used or ran out (LIVE-4741)', async () => {
    const { loadRunRewards } = await lib()
    for (const [stored, shown] of [['redeemed', 'used'], ['expired', 'lapsed']]) {
      tables.hunt_reward_grants = [{ id: 'g1', run_id: 'r1', reward_id: 'kept', state: stored }]
      expect((await loadRunRewards('r1', 'me'))?.find((r) => r.key === 'kept')).toEqual({ key: 'kept', title: 'Reward kept', state: shown })
    }
  })

  it('offers a reward again after its grant was revoked', async () => {
    const { loadRunRewards } = await lib()
    tables.hunt_reward_grants = [{ run_id: 'r1', reward_id: 'stop-one', state: 'revoked' }]
    expect((await loadRunRewards('r1', 'me'))?.find((r) => r.key === 'stop-one')?.state).toBe('ready')
  })

  it('reads nothing for another player\'s run or a failed read', async () => {
    const { loadRunRewards } = await lib()
    expect(await loadRunRewards('r1', 'someone-else')).toBeNull()
    failing = 'hunt_reward_grants'
    expect(await loadRunRewards('r1', 'me')).toBeNull()
  })

  // Owner decision, 21 December 2026: a reward that names a stop that closed goes only to players who
  // confirmed it. The player is told before they finish, not by a button that never opens.
  it('says a reward is out of reach when a stop it names has closed and this run never confirmed it', async () => {
    const { loadRunRewards } = await lib()
    const out = await loadRunRewards('r1', 'me', { withdrawnStops: ['b'], ended: false })
    expect(out).toEqual([
      { key: 'finisher', title: 'Reward finisher', state: 'locked' },
      { key: 'stop-one', title: 'Reward stop-one', state: 'ready' },
      { key: 'both', title: 'Reward both', state: 'out_of_reach', why: 'stop_closed', closedStops: ['b'] },
      { key: 'gone', title: 'Reward gone', state: 'none_left' },
      { key: 'kept', title: 'Reward kept', state: 'held', grantId: 'g1' },
    ])
  })

  it('keeps a reward open to the player who confirmed the stop before it closed', async () => {
    const { loadRunRewards } = await lib()
    // Stop a closed after this run confirmed it, so it is not withdrawn for this run; the caller passes none.
    expect((await loadRunRewards('r1', 'me', { withdrawnStops: [], ended: false }))?.find((r) => r.key === 'stop-one')).toEqual({ key: 'stop-one', title: 'Reward stop-one', state: 'ready' })
    // Even if a caller passed it by mistake, a credit already held wins: the database would grant it.
    expect((await loadRunRewards('r1', 'me', { withdrawnStops: ['a'], ended: false }))?.find((r) => r.key === 'stop-one')?.state).toBe('ready')
  })

  it('says the reward for finishing is out of reach when no stop is left, and not once the run is finished', async () => {
    const { loadRunRewards } = await lib()
    expect((await loadRunRewards('r1', 'me', { withdrawnStops: ['b'], ended: true }))?.find((r) => r.key === 'finisher')).toEqual({ key: 'finisher', title: 'Reward finisher', state: 'out_of_reach', why: 'no_finish' })
    tables.hunt_runs[0].state = 'completed'
    expect((await loadRunRewards('r1', 'me', { withdrawnStops: ['b'], ended: true }))?.find((r) => r.key === 'finisher')?.state).toBe('ready')
  })

  it('never hides a reward the run already holds behind a closed stop', async () => {
    const { loadRunRewards } = await lib()
    tables.hunt_reward_grants.push({ run_id: 'r1', reward_id: 'both', state: 'granted' })
    expect((await loadRunRewards('r1', 'me', { withdrawnStops: ['b'], ended: true }))?.find((r) => r.key === 'both')?.state).toBe('held')
  })

  it.each(['HUNTS_ENABLED', 'HUNTS_CLAIMS_ENABLED', 'HUNTS_REWARDS_ENABLED'])('is off while %s is off', async (flag) => {
    const { loadRunRewards } = await lib()
    vi.stubEnv(flag, '')
    expect(await loadRunRewards('r1', 'me')).toBeNull()
  })
})
