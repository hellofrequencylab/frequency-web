// FH-050: a run is marked finished once, only when its own edition's finish rule is met, and never on
// a read that could not be trusted.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
let tables: Record<string, Row[]> = {}
let failing: string | null = null

function builder(table: string) {
  let filter = (r: Row) => !!r
  let patch: Row | null = null
  const q: Record<string, unknown> = {}
  const rows = () => (tables[table] ?? []).filter(filter)
  const run = () => {
    if (failing === table) return { data: null, count: null, error: { message: 'down' } }
    const hit = rows()
    if (patch) for (const r of hit) Object.assign(r, patch)
    return { data: hit.map((r) => ({ ...r })), count: hit.length, error: null }
  }
  Object.assign(q, {
    select: () => q,
    eq: (col: string, val: unknown) => { const prev = filter; filter = (r) => prev(r) && r[col] === val; return q },
    update: (p: Row) => { patch = p; return q },
    insert: async (row: Row) => {
      if (failing === table) return { error: { message: 'down' } }
      ;(tables[table] ??= []).push(row)
      return { error: null }
    },
    upsert: async (input: Row | Row[]) => {
      if (failing === table) return { error: { message: 'down' } }
      const list = (tables[table] ??= [])
      for (const row of Array.isArray(input) ? input : [input]) {
        if (!list.some((r) => r.consumer === row.consumer && r.event_id === row.event_id)) list.push(row)
      }
      return { error: null }
    },
    maybeSingle: async () => { const out = run(); return { data: out.data?.[0] ?? null, error: out.error } },
    then: (res: (v: unknown) => unknown) => res(run()),
  })
  return q
}

const mocks = vi.hoisted(() => ({ trail: vi.fn(), settle: vi.fn(), closed: vi.fn(), older: vi.fn(), rpc: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => builder(t), rpc: mocks.rpc }) }))
vi.mock('./run-store', () => ({ loadEditionTrail: mocks.trail }))
vi.mock('./live-closures', () => ({ loadClosedPlacements: mocks.closed, loadClosedPlacementsBeforeSpaces: mocks.older }))
vi.mock('./sponsor-settlement', () => ({ settleSponsorMilestone: mocks.settle }))

const NOW = new Date('2026-12-01T12:00:00Z')
const mission = (key: string, needs: string[] = []) => ({ mission_key: key, kind: 'visit' as const, rule_groups: needs.length ? [{ logic: 'all' as const, members: needs }] : [] })
// Two stops in order; the finish needs the second.
const graph = { missions: [mission('a'), mission('b', ['a'])], finish: { rule_groups: [{ logic: 'all' as const, members: ['b'] }] } }
const credit = (key: string) => ({ run_id: 'r1', mission_key: key, disposition: 'credited', accepted_at: '2026-12-01T10:00:00Z' })

beforeEach(() => {
  vi.stubEnv('HUNTS_ENABLED', '1')
  vi.stubEnv('HUNTS_CLAIMS_ENABLED', '1')
  failing = null
  tables = {
    hunt_runs: [{ id: 'r1', hunt_id: 'h1', version_id: 'v1', state: 'active', completed_at: null }],
    hunt_progress: [credit('a'), credit('b')],
    hunt_audit: [],
  }
  mocks.trail.mockReset().mockResolvedValue({ huntId: 'h1', versionId: 'v1', graph })
  mocks.settle.mockReset().mockResolvedValue({ step: 'switch_off' })
  // No place is closed, and the finish command (migration 20270402120000) is not in this database yet:
  // PostgREST answers PGRST202 for a function it does not know, and the conditional update is used.
  mocks.closed.mockReset().mockResolvedValue([])
  mocks.rpc.mockReset().mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.hunt_run_finish' } })
})
afterEach(() => vi.unstubAllEnvs())

const lib = () => import('./run-finish')

describe('finishRunIfDone', () => {
  it('marks a run finished once its finish rule is met, audits it and settles the sponsor', async () => {
    const { finishRunIfDone } = await lib()
    expect(await finishRunIfDone('r1', NOW)).toEqual({ step: 'finished' })
    expect(tables.hunt_runs[0]).toMatchObject({ state: 'completed', completed_at: NOW.toISOString() })
    expect(tables.hunt_audit).toEqual([expect.objectContaining({ hunt_id: 'h1', run_id: 'r1', action: 'run_completed', target_kind: 'run' })])
    expect(mocks.trail).toHaveBeenCalledWith('h1', 'v1')
    expect(mocks.settle).toHaveBeenCalledWith('h1', NOW.getTime())
  })

  it('a second call changes nothing and writes no second audit row', async () => {
    const { finishRunIfDone } = await lib()
    await finishRunIfDone('r1', NOW)
    expect(await finishRunIfDone('r1', new Date('2026-12-02T12:00:00Z'))).toEqual({ step: 'already' })
    expect(tables.hunt_runs[0].completed_at).toBe(NOW.toISOString())
    expect(tables.hunt_audit).toHaveLength(1)
    expect(mocks.settle).toHaveBeenCalledTimes(1)
  })

  it('leaves a run active while the finish rule is not met, and ignores a reversed credit', async () => {
    const { finishRunIfDone } = await lib()
    tables.hunt_progress = [credit('a'), { ...credit('b'), disposition: 'reversed' }]
    expect(await finishRunIfDone('r1', NOW)).toEqual({ step: 'not_finished' })
    expect(tables.hunt_runs[0].state).toBe('active')
    expect(tables.hunt_audit).toHaveLength(0)
  })

  it.each(['withdrawn', 'expired'])('never finishes a %s run', async (state) => {
    const { finishRunIfDone } = await lib()
    tables.hunt_runs[0].state = state
    expect(await finishRunIfDone('r1', NOW)).toEqual({ step: 'not_active' })
    expect(tables.hunt_runs[0].state).toBe(state)
  })

  it('finishes nothing when the edition or the credits cannot be read', async () => {
    const { finishRunIfDone } = await lib()
    mocks.trail.mockResolvedValueOnce(null)
    expect(await finishRunIfDone('r1', NOW)).toEqual({ step: 'unreadable' })
    failing = 'hunt_progress'
    expect(await finishRunIfDone('r1', NOW)).toEqual({ step: 'unreadable' })
    expect(tables.hunt_runs[0].state).toBe('active')
    expect(await finishRunIfDone('missing', NOW)).toEqual({ step: 'not_found' })
  })

  it('keeps the finish when the audit row or the sponsor settle fails', async () => {
    const { finishRunIfDone } = await lib()
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    failing = 'hunt_audit'
    mocks.settle.mockRejectedValueOnce(new Error('down'))
    expect(await finishRunIfDone('r1', NOW)).toEqual({ step: 'finished' })
    expect(tables.hunt_runs[0].state).toBe('completed')
    expect(errors).toHaveBeenCalledTimes(2)
    errors.mockRestore()
  })

  it.each(['HUNTS_ENABLED', 'HUNTS_CLAIMS_ENABLED'])('with %s off nothing is read or written', async (flag) => {
    const { finishRunIfDone } = await lib()
    vi.stubEnv(flag, '')
    expect(await finishRunIfDone('r1', NOW)).toEqual({ step: 'disabled' })
    expect(tables.hunt_runs[0].state).toBe('active')
    expect(mocks.trail).not.toHaveBeenCalled()
  })
})

// FH-031V (owner ruling 2026-11-30): finishers of a Trail that ends at an Event are told once, in app and
// by email, through the Hunt outbox.
describe('finishRunIfDone queues the finale notice', () => {
  const EVENT = '11111111-2222-4333-8444-555555555555'
  beforeEach(() => {
    tables.hunt_runs[0].subject_profile_id = 'p1'
    tables.hunt_versions = [{ id: 'v1', hunt_id: 'h1', policy: { finale: { event_id: EVENT } } }]
    tables.hunt_outbox = []
  })

  it('queues one in-app and one email row under the finale aggregate, with ids only', async () => {
    const { finishRunIfDone } = await lib()
    expect(await finishRunIfDone('r1', NOW)).toEqual({ step: 'finished' })
    expect(tables.hunt_outbox.map((r) => r.consumer).sort()).toEqual(['finale_email', 'finale_inapp'])
    for (const row of tables.hunt_outbox) {
      expect(row).toMatchObject({ hunt_id: 'h1', event_id: 'finale-finished:r1', aggregate_kind: 'finale', aggregate_id: EVENT, event_type: 'hunt.finale.finished' })
      expect(row.payload).toEqual({ run_id: 'r1', version_id: 'v1', event_id: EVENT, profile_id: 'p1' })
    }
  })

  it('tells a finisher once: a second finish call queues nothing more', async () => {
    const { finishRunIfDone } = await lib()
    await finishRunIfDone('r1', NOW)
    tables.hunt_runs[0].state = 'active'
    await finishRunIfDone('r1', NOW)
    expect(tables.hunt_outbox).toHaveLength(2)
  })

  it('queues nothing for a Trail with no finale', async () => {
    const { finishRunIfDone } = await lib()
    tables.hunt_versions = [{ id: 'v1', hunt_id: 'h1', policy: {} }]
    expect(await finishRunIfDone('r1', NOW)).toEqual({ step: 'finished' })
    expect(tables.hunt_outbox).toHaveLength(0)
  })

  it('keeps the finish when the notice cannot be queued', async () => {
    const { finishRunIfDone } = await lib()
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    failing = 'hunt_outbox'
    expect(await finishRunIfDone('r1', NOW)).toEqual({ step: 'finished' })
    expect(tables.hunt_runs[0].state).toBe('completed')
    expect(errors).toHaveBeenCalledWith('[hunts] run finished, finale notice not queued', expect.anything())
    errors.mockRestore()
  })
})

// Owner decision, 21 December 2026: a Trail stays finishable on the stops that are left when a partner
// venue withdraws. The finish is written by hunt_run_finish, which checks the facts the decision rested
// on under the run lock (proven on real PostgreSQL in test/local-db/hunts_partner_withdrawal_finish.py).
// Here the command is a stand-in: these tests pin what the app sends and how it reads each answer.
describe('finishRunIfDone when a venue has left', () => {
  const stop = (key: string, needs: string[] = []) => ({
    mission_key: key, kind: 'visit' as const, placements: [{ placement_key: `p-${key}`, venue: `venue-${key}` }],
    rule_groups: needs.length ? [{ logic: 'all' as const, members: needs }] : [],
  })
  const twoStops = { missions: [stop('a'), stop('b', ['a'])], finish: { rule_groups: [{ logic: 'all' as const, members: ['b'] }] } }
  const command = (result: string) => ({ data: { result, completed_at: '2026-12-01T12:00:01Z' }, error: null })
  beforeEach(() => {
    mocks.trail.mockResolvedValue({ huntId: 'h1', versionId: 'v1', graph: twoStops })
    tables.hunt_progress = [credit('a')]
    mocks.rpc.mockResolvedValue(command('finished'))
  })

  it('one of two stops is not a finish while both venues are open, and the command is not called', async () => {
    const { finishRunIfDone } = await lib()
    expect(await finishRunIfDone('r1', NOW)).toEqual({ step: 'not_finished' })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('finishes on the stop that is left, sending the credited count and the closed placements it counted out', async () => {
    const { finishRunIfDone } = await lib()
    mocks.closed.mockResolvedValue(['p-b'])
    expect(await finishRunIfDone('r1', NOW)).toEqual({ step: 'finished' })
    expect(mocks.closed).toHaveBeenCalledWith('h1', 'v1', NOW.toISOString())
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
    expect(mocks.rpc).toHaveBeenCalledWith('hunt_run_finish', { p_run_id: 'r1', p_expected_credited_count: 1, p_closed_placements: ['p-b'] })
    // The command wrote the run and its audit row in one transaction; the app writes neither again.
    expect(tables.hunt_runs[0].state).toBe('active')
    expect(tables.hunt_audit).toHaveLength(0)
    expect(mocks.settle).toHaveBeenCalledTimes(1)
  })

  it('a second device reads already, and settles nothing twice', async () => {
    const { finishRunIfDone } = await lib()
    mocks.closed.mockResolvedValue(['p-b'])
    mocks.rpc.mockResolvedValue(command('already'))
    expect(await finishRunIfDone('r1', NOW)).toEqual({ step: 'already' })
    expect(mocks.settle).not.toHaveBeenCalled()
  })

  it('rereads once when the venue came back between the read and the write, and then finishes nothing', async () => {
    const { finishRunIfDone } = await lib()
    mocks.closed.mockResolvedValueOnce(['p-b']).mockResolvedValueOnce([])
    mocks.rpc.mockResolvedValueOnce(command('stale_closures'))
    expect(await finishRunIfDone('r1', NOW)).toEqual({ step: 'not_finished' })
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
    expect(mocks.closed).toHaveBeenCalledTimes(2)
  })

  it('rereads once when a credit landed, and never loops', async () => {
    const { finishRunIfDone } = await lib()
    mocks.closed.mockResolvedValue(['p-b'])
    mocks.rpc.mockResolvedValue(command('stale_progress'))
    expect(await finishRunIfDone('r1', NOW)).toEqual({ step: 'unreadable' })
    expect(mocks.rpc).toHaveBeenCalledTimes(2)
    expect(mocks.settle).not.toHaveBeenCalled()
  })

  it('does not finish a member with one of two stops when no stop is left', async () => {
    const { finishRunIfDone } = await lib()
    mocks.closed.mockResolvedValue(['p-a', 'p-b'])
    expect(await finishRunIfDone('r1', NOW)).toEqual({ step: 'not_finished' })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('counts nothing out when the closures cannot be read: the published rule alone decides', async () => {
    const { finishRunIfDone } = await lib()
    mocks.closed.mockResolvedValue(null)
    expect(await finishRunIfDone('r1', NOW)).toEqual({ step: 'not_finished' })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('a finish by the published rule rests on no closure, and says so to the command', async () => {
    const { finishRunIfDone } = await lib()
    tables.hunt_progress = [credit('a'), credit('b')]
    mocks.closed.mockResolvedValue(['p-b'])
    expect(await finishRunIfDone('r1', NOW)).toEqual({ step: 'finished' })
    expect(mocks.rpc).toHaveBeenCalledWith('hunt_run_finish', { p_run_id: 'r1', p_expected_credited_count: 2, p_closed_placements: null })
  })

  it.each([['run_not_active', 'not_active'], ['run_not_found', 'not_found'], ['hunt_not_live', 'unreadable'], ['something_new', 'unreadable']])(
    'reads the command answer %s as %s and settles nothing', async (result, step) => {
      const { finishRunIfDone } = await lib()
      mocks.closed.mockResolvedValue(['p-b'])
      mocks.rpc.mockResolvedValue(command(result))
      expect(await finishRunIfDone('r1', NOW)).toEqual({ step })
      expect(mocks.settle).not.toHaveBeenCalled()
    })

  it('a command that fails for any other reason finishes nothing, and does not fall back to a plain update', async () => {
    const { finishRunIfDone } = await lib()
    mocks.closed.mockResolvedValue(['p-b'])
    mocks.rpc.mockResolvedValue({ data: null, error: { code: '57014', message: 'timeout' } })
    expect(await finishRunIfDone('r1', NOW)).toEqual({ step: 'unreadable' })
    expect(tables.hunt_runs[0].state).toBe('active')
  })

  it('before the command exists, the shortened route is still finished once by the conditional update', async () => {
    const { finishRunIfDone } = await lib()
    mocks.closed.mockResolvedValue(['p-b'])
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'not found' } })
    expect(await finishRunIfDone('r1', NOW)).toEqual({ step: 'finished' })
    expect(tables.hunt_runs[0]).toMatchObject({ state: 'completed', completed_at: NOW.toISOString() })
    expect(tables.hunt_audit).toHaveLength(1)
    expect(await finishRunIfDone('r1', NOW)).toEqual({ step: 'already' })
    expect(tables.hunt_audit).toHaveLength(1)
  })
})

// Owner decision, 21 December 2026: an inactive venue Space closes its stops. Until migration
// 20270402120100 is installed the finish command does not count them, and says so by leaving
// `counts_spaces` off its stale_closures answer.
describe('finishRunIfDone when a venue Space is suspended', () => {
  const stop = (key: string, needs: string[] = []) => ({
    mission_key: key, kind: 'visit' as const, placements: [{ placement_key: `p-${key}`, venue: `venue-${key}` }],
    rule_groups: needs.length ? [{ logic: 'all' as const, members: needs }] : [],
  })
  const twoStops = { missions: [stop('a'), stop('b', ['a'])], finish: { rule_groups: [{ logic: 'all' as const, members: ['b'] }] } }
  const said = (result: string, extra: Record<string, unknown> = {}) => ({ data: { result, ...extra }, error: null })
  beforeEach(() => {
    mocks.trail.mockResolvedValue({ huntId: 'h1', versionId: 'v1', graph: twoStops })
    tables.hunt_progress = [credit('a')]
    mocks.closed.mockResolvedValue(['p-b'])
    mocks.older.mockReset()
  })

  it('with the migration installed, finishes in one call on the stop that is left', async () => {
    const { finishRunIfDone } = await lib()
    mocks.rpc.mockResolvedValue(said('finished'))
    expect(await finishRunIfDone('r1', NOW)).toEqual({ step: 'finished' })
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
    expect(mocks.older).not.toHaveBeenCalled()
  })

  it('with the migration installed, a stale answer is a stale answer: nothing is sent again by the older rule', async () => {
    const { finishRunIfDone } = await lib()
    mocks.closed.mockResolvedValueOnce(['p-b']).mockResolvedValueOnce([])
    mocks.rpc.mockResolvedValueOnce(said('stale_closures', { counts_spaces: true }))
    expect(await finishRunIfDone('r1', NOW)).toEqual({ step: 'not_finished' })
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
    expect(mocks.older).not.toHaveBeenCalled()
  })

  it('without the migration, sends the same finish once more with the placements the older command counts', async () => {
    const { finishRunIfDone } = await lib()
    mocks.older.mockResolvedValue([])
    mocks.rpc.mockResolvedValueOnce(said('stale_closures')).mockResolvedValueOnce(said('finished'))
    expect(await finishRunIfDone('r1', NOW)).toEqual({ step: 'finished' })
    expect(mocks.older).toHaveBeenCalledWith('h1', 'v1', NOW.toISOString())
    expect(mocks.rpc).toHaveBeenNthCalledWith(1, 'hunt_run_finish', { p_run_id: 'r1', p_expected_credited_count: 1, p_closed_placements: ['p-b'] })
    expect(mocks.rpc).toHaveBeenNthCalledWith(2, 'hunt_run_finish', { p_run_id: 'r1', p_expected_credited_count: 1, p_closed_placements: [] })
    expect(mocks.settle).toHaveBeenCalledTimes(1)
  })

  it('without the migration, a partner that changed meanwhile still refuses: two attempts, then nothing written', async () => {
    const { finishRunIfDone } = await lib()
    mocks.older.mockResolvedValue([])
    mocks.rpc.mockResolvedValue(said('stale_closures'))
    expect((await finishRunIfDone('r1', NOW)).step).not.toBe('finished')
    expect(mocks.rpc).toHaveBeenCalledTimes(4)
    expect(mocks.settle).not.toHaveBeenCalled()
  })

  it('without the migration, when the older list is the same or cannot be read, nothing is sent again', async () => {
    const { finishRunIfDone } = await lib()
    mocks.older.mockResolvedValueOnce(['p-b']).mockResolvedValueOnce(null)
    mocks.rpc.mockResolvedValue(said('stale_closures'))
    expect((await finishRunIfDone('r1', NOW)).step).not.toBe('finished')
    expect(mocks.rpc).toHaveBeenCalledTimes(2)
  })
})
