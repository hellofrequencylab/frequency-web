// The solo and team claim doors while migration 20270402120100 is not installed: a venue Space that is
// suspended, or that is suspended inside the request, does not keep a visit. Mocked: the store reads
// and the claim command (which here behaves like the command before the migration: it never reads the
// Space). The guard itself is proven in claim-space-guard.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), closed: vi.fn(), trail: vi.fn(), snapshot: vi.fn(), mission: vi.fn(), finish: vi.fn() }))
type Row = Record<string, unknown>
let tables: Record<string, Row[]>
let spaceReads = 0
let deleted: string[] = []
function from(table: string) {
  let rows = tables[table] ?? []
  let verb = 'select'
  const q: Record<string, unknown> = {
    select: () => q, order: () => q, limit: () => q,
    delete: () => { verb = 'delete'; return q },
    update: () => { verb = 'update'; return q },
    insert: () => { verb = 'insert'; return q },
    eq(column: string, value: unknown) { if (!column.includes('->>')) rows = rows.filter((r) => r[column] === value); return q },
    in(column: string, values: unknown[]) { rows = rows.filter((r) => values.includes(r[column])); return q },
    maybeSingle: async () => { if (table === 'spaces') spaceReads++; return { data: rows[0] ?? null, error: null } },
    then: (resolve: (v: unknown) => unknown) => {
      if (verb === 'delete') { deleted.push(table); tables[table] = (tables[table] ?? []).filter((r) => !rows.includes(r)) }
      return resolve({ data: rows, count: rows.length, error: null })
    },
  }
  return q
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from, rpc: mocks.rpc }) }))
vi.mock('./run-store', () => ({ isPublishedTrailVersion: async () => true, loadPublishedTrail: mocks.trail, loadEditionTrail: vi.fn(), loadRunProgressSnapshot: mocks.snapshot }))
vi.mock('./live-closures', () => ({ loadClosedPlacements: mocks.closed }))
vi.mock('./run-finish', () => ({ finishRunIfDone: mocks.finish }))
vi.mock('./staff-store', () => ({ huntRpc: () => mocks.rpc, loadUniquePlacementMission: mocks.mission }))

import { signingSecret } from '@/lib/signing-secret'
import { claimAsPlayer } from './claim-store'
import { issueClaimToken } from './placement'

const NOW = 1_800_000_000
const SHOP = 'space-shop'
const graph = {
  missions: [{ mission_key: 'stop-1', placements: [{ placement_key: 'pl-1', venue: SHOP }], rule_groups: [] }],
  finish: { rule_groups: [{ logic: 'all' as const, members: ['stop-1'] }] },
}
const trail = { huntId: 'h-1', slug: 'sample-route', versionId: 'v-1', revision: 1, title: 'Sample route', huntState: 'published', graph, content: [] }
const scan = () => {
  const token = issueClaimToken({ secret: signingSecret('hunt-claim-proof', ['HUNTS_PROOF_SECRET']), scope: { runId: 'run-1', placementId: 'pl-1' }, now: NOW })
  return { placementId: 'pl-1', token, idempotencyKey: 'key-pl-1', nowEpoch: NOW + 1 }
}
/** The command before the migration: credits without reading the Space; asked again, says already credited. */
const olderCommand = (onCredit: () => void = () => {}) => {
  let credited = false
  mocks.rpc.mockImplementation(async (_fn: string, args: Row) => {
    if (String(args.p_idempotency_key).startsWith('space-rule:')) return { data: { result: 'already_credited' }, error: null }
    credited = true
    tables.hunt_progress = [{ run_id: 'run-1', mission_key: 'stop-1', credited_claim_id: 'c-1', disposition: 'credited' }]
    onCredit()
    return { data: { result: 'credited', claim_id: 'c-1' }, error: null }
  })
  return () => credited
}

beforeEach(() => {
  vi.stubEnv('HUNTS_ENABLED', '1')
  vi.stubEnv('HUNTS_CLAIMS_ENABLED', '1')
  vi.stubEnv('HUNTS_PROOF_SECRET', 'test-proof-secret')
  spaceReads = 0
  deleted = []
  tables = {
    hunts: [{ id: 'h-1', slug: 'sample-route', status: 'live', visibility: 'unlisted', current_version_id: 'v-1' }],
    hunt_runs: [{ id: 'run-1', hunt_id: 'h-1', version_id: 'v-1', subject_profile_id: 'local-member', state: 'active' }],
    hunt_placements: [{ id: 'pl-1', hunt_id: 'h-1', revoked_at: null, medium: 'qr' }],
    hunt_mission_placements: [{ version_id: 'v-1', mission_key: 'stop-1', placement_id: 'pl-1', venue_space_id: SHOP }],
    spaces: [{ id: SHOP, status: 'active' }],
    hunt_progress: [],
  }
  mocks.mission.mockResolvedValue('stop-1')
  mocks.trail.mockResolvedValue(trail)
  mocks.snapshot.mockResolvedValue({ credits: [], total: 0 })
  mocks.closed.mockResolvedValue([])
  mocks.finish.mockResolvedValue({ step: 'finished' })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); vi.restoreAllMocks() })

describe('the solo claim door and a venue Space suspended inside the request (migration not installed)', () => {
  it('an active Space is credited as before, and the credit asks for the finish', async () => {
    olderCommand()
    expect(await claimAsPlayer('local-member', scan())).toMatchObject({ ok: true, result: 'credited' })
    expect(spaceReads).toBe(2)
    expect(mocks.finish).toHaveBeenCalledWith('run-1')
    expect(deleted).toEqual([])
  })

  it('a Space suspended after the closures were read, but before the write, is refused: the command is never called', async () => {
    const credited = olderCommand()
    // The closure read at the top of the request saw an active Space (mocks.closed is empty); it is suspended now.
    tables.spaces[0].status = 'suspended'
    expect(await claimAsPlayer('local-member', scan())).toEqual({ ok: true, result: 'venue_not_active', replayed: false })
    expect(credited()).toBe(false)
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(mocks.finish).not.toHaveBeenCalled()
  })

  it('a Space suspended while the command runs: the credit is voided in the same request, the member reads closed, and nothing is finished on it', async () => {
    const credited = olderCommand(() => { tables.spaces[0].status = 'suspended' })
    expect(await claimAsPlayer('local-member', scan())).toEqual({ ok: true, result: 'venue_not_active', replayed: false })
    expect(credited()).toBe(true)
    expect(tables.hunt_progress).toEqual([])
    expect(deleted).toContain('hunt_progress')
    expect(mocks.finish).not.toHaveBeenCalled()
  })

  it('a Space that cannot be read before the write refuses the visit as unavailable', async () => {
    olderCommand()
    tables.spaces[0].status = null
    expect(await claimAsPlayer('local-member', scan())).toEqual({ ok: false, reason: 'eligibility_unavailable' })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  // Path A's Hunts decision: venue staff actions and player scans are different paths. Owning a
  // suspended Space takes away the owner's authority to act for it (venue-facts.test.ts); it does not
  // stop the same person playing, and it does not open their own venue's stop to them either.
  it('the owner of a suspended Space still plays: their scan at a second, active venue is credited', async () => {
    olderCommand()
    tables.spaces.push({ id: 'space-own', status: 'suspended', owner_profile_id: 'local-member' })
    expect(await claimAsPlayer('local-member', scan())).toMatchObject({ ok: true, result: 'credited' })
    expect(mocks.finish).toHaveBeenCalledWith('run-1')
  })

  it.each(['suspended', 'archived'])('the owner of a %s venue cannot confirm the stop at their own venue as a player', async (status) => {
    const credited = olderCommand()
    Object.assign(tables.spaces[0], { status, owner_profile_id: 'local-member' })
    expect(await claimAsPlayer('local-member', scan())).toEqual({ ok: true, result: 'venue_not_active', replayed: false })
    expect(credited()).toBe(false)
  })

  it('a second Space being suspended changes nothing for this stop', async () => {
    olderCommand()
    tables.spaces.push({ id: 'space-elsewhere', status: 'suspended' })
    expect(await claimAsPlayer('local-member', scan())).toMatchObject({ ok: true, result: 'credited' })
  })
})

// Path A asked for the printed-code behaviour to be checked before a suspended venue stays on a live
// Trail. A member standing at the door with the printed code reads why: the place is closed. Before,
// a closure the app had already read answered "not open for you yet", which is about the route, not the venue.
describe('a printed code scanned at a venue the app already knows is closed', () => {
  it('answers that the place is closed, and calls no command', async () => {
    olderCommand()
    mocks.closed.mockResolvedValue(['pl-1'])
    expect(await claimAsPlayer('local-member', scan())).toEqual({ ok: true, result: 'venue_not_active', replayed: false })
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(spaceReads).toBe(0)
  })

  it('a stop the member confirmed before the venue closed still reads as theirs', async () => {
    olderCommand()
    mocks.closed.mockResolvedValue(['pl-1'])
    mocks.snapshot.mockResolvedValue({ credits: [{ mission_key: 'stop-1' }], total: 1 })
    expect(await claimAsPlayer('local-member', scan())).toEqual({ ok: true, result: 'already_credited', replayed: false })
  })

  it('a stop that is only locked by the route keeps the route answer', async () => {
    olderCommand()
    mocks.trail.mockResolvedValue({ ...trail, graph: { ...graph, missions: [{ ...graph.missions[0], rule_groups: [{ logic: 'all' as const, members: ['stop-0'] }] }, { mission_key: 'stop-0', placements: [{ placement_key: 'pl-0', venue: SHOP }], rule_groups: [] }] } })
    expect(await claimAsPlayer('local-member', scan())).toEqual({ ok: false, reason: 'mission_not_eligible' })
  })
})
