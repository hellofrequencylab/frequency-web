// A stop behind a venue that left must not lock the stops after it (owner decision, 21 December 2026).
// The solo claim door reads which placements are closed now and evaluates the route with them counted
// out. The database command still refuses the closed stop itself (`venue_not_active`, proven on real
// PostgreSQL in test/local-db/hunts_two_space_route.py). Mocked: the store reads and the command.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(), closed: vi.fn(), trail: vi.fn(), edition: vi.fn(), snapshot: vi.fn(), mission: vi.fn(), finish: vi.fn(),
}))
type Row = Record<string, unknown>
let tables: Record<string, Row[]>
function from(table: string) {
  let rows = tables[table] ?? []
  const q: Record<string, unknown> = {
    select: () => q, order: () => q, limit: () => q,
    eq(column: string, value: unknown) { rows = rows.filter((r) => r[column] === value); return q },
    in(column: string, values: unknown[]) { rows = rows.filter((r) => values.includes(r[column])); return q },
    maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
    then: (resolve: (v: unknown) => unknown) => resolve({ data: rows, count: rows.length, error: null }),
  }
  return q
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from, rpc: mocks.rpc }) }))
vi.mock('./run-store', () => ({ isPublishedTrailVersion: async () => true, loadPublishedTrail: mocks.trail, loadEditionTrail: mocks.edition, loadRunProgressSnapshot: mocks.snapshot }))
vi.mock('./live-closures', () => ({ loadClosedPlacements: mocks.closed }))
vi.mock('./run-finish', () => ({ finishRunIfDone: mocks.finish }))
vi.mock('./staff-store', () => ({ huntRpc: () => mocks.rpc, loadUniquePlacementMission: mocks.mission }))

import { signingSecret } from '@/lib/signing-secret'
import { claimAsPlayer } from './claim-store'
import { issueClaimToken } from './placement'

const NOW = 1_800_000_000
const stop = (key: string, placement: string, venue: string, needs: string[] = []) => ({
  mission_key: key, placements: [{ placement_key: placement, venue }], rule_groups: needs.length ? [{ logic: 'all' as const, members: needs }] : [],
})
// Three stops in order. Stop 2 is at the partner venue, the Sample Print Shop.
const graph = {
  missions: [stop('stop-1', 'pl-1', 'studio'), stop('stop-2', 'pl-2', 'shop', ['stop-1']), stop('stop-3', 'pl-3', 'studio', ['stop-2'])],
  finish: { rule_groups: [{ logic: 'all' as const, members: ['stop-3'] }] },
}
const trail = { huntId: 'h-1', slug: 'sample-route', versionId: 'v-1', revision: 1, title: 'Sample route', huntState: 'published', graph, content: [] }

function at(placementId: string, missionKey: string) {
  tables.hunt_placements = [{ id: placementId, hunt_id: 'h-1', revoked_at: null, medium: 'qr' }]
  mocks.mission.mockResolvedValue(missionKey)
  const token = issueClaimToken({ secret: signingSecret('hunt-claim-proof', ['HUNTS_PROOF_SECRET']), scope: { runId: 'run-1', placementId }, now: NOW })
  return { placementId, token, idempotencyKey: `key-${placementId}`, nowEpoch: NOW + 1 }
}

beforeEach(() => {
  vi.stubEnv('HUNTS_ENABLED', '1')
  vi.stubEnv('HUNTS_CLAIMS_ENABLED', '1')
  vi.stubEnv('HUNTS_PROOF_SECRET', 'test-proof-secret')
  tables = {
    hunts: [{ id: 'h-1', slug: 'sample-route', status: 'live', visibility: 'unlisted', current_version_id: 'v-1' }],
    hunt_runs: [{ id: 'run-1', hunt_id: 'h-1', version_id: 'v-1', subject_profile_id: 'local-member', state: 'active' }],
  }
  mocks.trail.mockResolvedValue(trail)
  mocks.snapshot.mockResolvedValue({ credits: [{ mission_key: 'stop-1' }], total: 1 })
  mocks.closed.mockResolvedValue([])
  mocks.rpc.mockResolvedValue({ data: { result: 'credited', claim_id: 'c-1' }, error: null })
  mocks.finish.mockResolvedValue({ step: 'not_finished' })
})
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks() })

describe('the solo claim door when the venue of an earlier stop has left', () => {
  it('while the Shop is a partner, stop 3 waits for stop 2', async () => {
    expect(await claimAsPlayer('local-member', at('pl-3', 'stop-3'))).toEqual({ ok: false, reason: 'mission_not_eligible' })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('after the Shop left, stop 3 opens for a member who did stop 1, and the credit asks for the finish', async () => {
    mocks.closed.mockResolvedValue(['pl-2'])
    expect(await claimAsPlayer('local-member', at('pl-3', 'stop-3'))).toMatchObject({ ok: true, result: 'credited' })
    expect(mocks.closed).toHaveBeenCalledWith('h-1', 'v-1')
    expect(mocks.rpc).toHaveBeenCalledWith('hunt_claim_apply', expect.objectContaining({ p_mission_key: 'stop-3', p_placement_id: 'pl-3', p_expected_progress_count: 1 }))
    expect(mocks.finish).toHaveBeenCalledWith('run-1')
  })

  it('after the Shop left, stop 3 still waits for stop 1: nothing open is skipped', async () => {
    mocks.closed.mockResolvedValue(['pl-2'])
    mocks.snapshot.mockResolvedValue({ credits: [], total: 0 })
    expect(await claimAsPlayer('local-member', at('pl-3', 'stop-3'))).toEqual({ ok: false, reason: 'mission_not_eligible' })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  // Round 5: still refused before any command, and now in the venue's words ("this place is closed"),
  // not the route's ("not open for you yet"). app/(main)/hunts/p/[code]/route.ts turns it into place_closed.
  it('the stop at the Shop itself is refused before any command, as a closed place', async () => {
    mocks.closed.mockResolvedValue(['pl-2'])
    expect(await claimAsPlayer('local-member', at('pl-2', 'stop-2'))).toEqual({ ok: true, result: 'venue_not_active', replayed: false })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('when the closures cannot be read, the published order holds', async () => {
    mocks.closed.mockResolvedValue(null)
    expect(await claimAsPlayer('local-member', at('pl-3', 'stop-3'))).toEqual({ ok: false, reason: 'mission_not_eligible' })
  })

  it('another member cannot use this member\'s run', async () => {
    mocks.closed.mockResolvedValue(['pl-2'])
    expect(await claimAsPlayer('someone-else', at('pl-3', 'stop-3'))).toMatchObject({ ok: false })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })
})
