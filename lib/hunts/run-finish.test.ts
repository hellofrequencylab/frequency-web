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
    maybeSingle: async () => { const out = run(); return { data: out.data?.[0] ?? null, error: out.error } },
    then: (res: (v: unknown) => unknown) => res(run()),
  })
  return q
}

const mocks = vi.hoisted(() => ({ trail: vi.fn(), settle: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => builder(t) }) }))
vi.mock('./run-store', () => ({ loadEditionTrail: mocks.trail }))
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
