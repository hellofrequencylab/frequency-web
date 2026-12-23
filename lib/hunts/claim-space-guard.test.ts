// The app's guard for a venue Space that stops being active inside one claim request, while migration
// 20270402120100 is not installed. Mocked: a scripted service-role client and claim command. What is
// left open without the migration is shown on real PostgreSQL in
// test/local-db/hunts_fallback_suspension_guard.py; the guard's own file lists it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { claimAtActiveSpace } from './claim-space-guard'

type Row = Record<string, unknown>
let tables: Record<string, Row[]>
/** Every write the guard made, in order: [verb, table, filters, payload]. */
let writes: [string, string, Record<string, unknown>, unknown][]
/** Tables whose next read fails, and how many times. */
let failReads: Record<string, number>
let failWrites: Set<string>
/** Run just before the Nth read of `spaces` (1 = before the command, 2 = after it). */
let onSpaceRead: ((n: number) => void) | null
let spaceReads: number

function from(table: string) {
  const filters: Record<string, unknown> = {}
  let verb: 'select' | 'delete' | 'update' | 'insert' = 'select'
  let payload: unknown = null
  const match = () => (tables[table] ?? []).filter((r) => Object.entries(filters).every(([c, v]) => (c === 'response_ref->>claim_id' ? (r.response_ref as Row | undefined)?.claim_id === v : r[c] === v)))
  const settle = () => {
    if (verb === 'select') {
      if (table === 'spaces') { spaceReads++; onSpaceRead?.(spaceReads) }
      if ((failReads[table] ?? 0) > 0) { failReads[table]--; return { data: null, error: { message: 'down' } } }
      return { data: match(), error: null }
    }
    if (failWrites.has(`${verb}:${table}`)) return { data: null, error: { message: 'write refused' } }
    writes.push([verb, table, { ...filters }, payload])
    const hit = match()
    if (verb === 'delete') tables[table] = (tables[table] ?? []).filter((r) => !hit.includes(r))
    if (verb === 'update') hit.forEach((r) => Object.assign(r, payload as Row))
    if (verb === 'insert') (tables[table] ??= []).push(payload as Row)
    return { data: hit, error: null }
  }
  const q: Record<string, unknown> = {
    select: () => q,
    eq: (c: string, v: unknown) => { filters[c] = v; return q },
    delete: () => { verb = 'delete'; return q },
    update: (p: Row) => { verb = 'update'; payload = p; return q },
    insert: (p: Row) => { verb = 'insert'; payload = p; return q },
    maybeSingle: async () => { const out = settle(); return { data: out.data?.[0] ?? null, error: out.error } },
    then: (resolve: (v: unknown) => unknown) => Promise.resolve(settle()).then(resolve),
  }
  return q
}
// eslint-disable-next-line no-restricted-syntax -- a scripted stand-in for this test, not the admin client
const client = { from } as unknown as SupabaseClient

const SHOP = 'space-shop'
const scope = { huntId: 'h-1', versionId: 'v-1', runId: 'run-1', missionKey: 'stop-2', placementId: 'pl-2', assurance: 'signed_node' }
/** The claim command as the database before 20270402120100 runs it: it never reads the Space. */
const credit = () => {
  tables.hunt_claims.push({ id: 'c-1', run_id: 'run-1', mission_key: 'stop-2', evidence_id: 'node:pl-2', state: 'accepted' })
  tables.hunt_progress.push({ run_id: 'run-1', mission_key: 'stop-2', credited_claim_id: 'c-1', disposition: 'credited' })
  tables.hunt_outbox.push({ consumer: 'projection', event_id: 'claim-c-1', status: 'pending' })
  tables.hunt_command_keys.push({ action: 'claim_apply', hunt_id: 'h-1', idempotency_key: 'key-1', response_ref: { result: 'credited', claim_id: 'c-1' } })
  return { result: 'credited', claimId: 'c-1', replayed: false }
}
const call = vi.fn(async () => credit())
/** Step 4's question. `older`: the command before the migration; `newer`: the one that reads the Space. */
const rpc = vi.fn()
const older = { data: { result: 'already_credited' }, error: null }
const newer = { data: { result: 'venue_not_active', why: 'space_inactive' }, error: null }
const suspend = () => { tables.spaces[0].status = 'suspended' }
const guard = () => claimAtActiveSpace(client, rpc, scope, call)

beforeEach(() => {
  tables = {
    hunt_mission_placements: [{ version_id: 'v-1', mission_key: 'stop-2', placement_id: 'pl-2', venue_space_id: SHOP }],
    spaces: [{ id: SHOP, status: 'active' }],
    hunt_runs: [{ id: 'run-1', subject_profile_id: 'local-member' }],
    hunt_claims: [], hunt_progress: [], hunt_outbox: [], hunt_command_keys: [], hunt_compensations: [], hunt_audit: [],
  }
  writes = []
  failReads = {}
  failWrites = new Set()
  onSpaceRead = null
  spaceReads = 0
  call.mockClear()
  rpc.mockReset()
  rpc.mockResolvedValue(older)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

describe('a venue Space that is active throughout', () => {
  it('lets the command answer, reads the Space before and after, and writes nothing of its own', async () => {
    expect(await guard()).toEqual({ step: 'answered', out: { result: 'credited', claimId: 'c-1', replayed: false } })
    expect([call.mock.calls.length, spaceReads, writes.length, rpc.mock.calls.length]).toEqual([1, 2, 0, 0])
  })

  it('does not read the Space again for an answer that is not a new credit', async () => {
    for (const out of [{ result: 'already_credited', replayed: false }, { result: 'credited', claimId: 'c-1', replayed: true }, { result: 'stale_progress', replayed: false }]) {
      spaceReads = 0
      call.mockResolvedValueOnce(out as never)
      expect(await guard()).toEqual({ step: 'answered', out })
      expect(spaceReads).toBe(1)
    }
  })

  it('passes a placement with no venue Space straight to the command', async () => {
    tables.hunt_mission_placements[0].venue_space_id = null
    expect((await guard()).step).toBe('answered')
    expect(spaceReads).toBe(0)
  })
})

describe('a venue Space that is not active before the command', () => {
  it.each(['suspended', 'archived'])('refuses a %s Space without calling the command or writing anything', async (status) => {
    tables.spaces[0].status = status
    expect(await guard()).toEqual({ step: 'refused' })
    expect([call.mock.calls.length, writes.length]).toEqual([0, 0])
  })

  it('refuses as unavailable when the venue or the Space cannot be read, and calls nothing', async () => {
    failReads = { spaces: 1 }
    expect(await guard()).toEqual({ step: 'unreadable' })
    failReads = { hunt_mission_placements: 1 }
    expect(await guard()).toEqual({ step: 'unreadable' })
    tables.spaces[0].status = 7
    expect(await guard()).toEqual({ step: 'unreadable' })
    expect(call).not.toHaveBeenCalled()
  })
})

describe('a suspension that lands inside the request, on the command before the migration', () => {
  beforeEach(() => { onSpaceRead = (n) => { if (n === 2) suspend() } })

  it('voids the credit in the same request: the credit is gone, the claim is kept as reversed, and it is recorded', async () => {
    expect(await guard()).toEqual({ step: 'voided' })
    expect(tables.hunt_progress).toEqual([])
    expect(tables.hunt_claims).toEqual([{ id: 'c-1', run_id: 'run-1', mission_key: 'stop-2', evidence_id: 'void:c-1', state: 'reversed', reason: 'venue_space_inactive' }])
    expect(tables.hunt_outbox).toEqual([])
    expect(tables.hunt_command_keys).toEqual([])
    expect(tables.hunt_compensations).toEqual([expect.objectContaining({ hunt_id: 'h-1', run_id: 'run-1', claim_id: 'c-1' })])
    expect(tables.hunt_audit).toEqual([expect.objectContaining({ action: 'claim_voided', target_id: 'c-1', after_state: { mission_key: 'stop-2', placement_id: 'pl-2', venue_space_id: SHOP, reason: 'venue_space_inactive' } })])
  })

  it('removes the credit first, and only the credit this request earned', async () => {
    await guard()
    expect(writes[0]).toEqual(['delete', 'hunt_progress', { run_id: 'run-1', mission_key: 'stop-2', credited_claim_id: 'c-1', disposition: 'credited' }, null])
    expect(writes.map((w) => `${w[0]}:${w[1]}`)).toEqual(['delete:hunt_progress', 'update:hunt_claims', 'insert:hunt_compensations', 'delete:hunt_outbox', 'delete:hunt_command_keys', 'insert:hunt_audit'])
  })

  it('asks the command which rule it runs with the run\'s own subject and the same assurance, under a throwaway key', async () => {
    await guard()
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('hunt_claim_apply', expect.objectContaining({
      p_actor: 'local-member', p_run_id: 'run-1', p_mission_key: 'stop-2', p_placement_id: 'pl-2', p_assurance: 'signed_node', p_idempotency_key: 'space-rule:c-1', p_expected_progress_count: null,
    }))
  })

  it('leaves an outbox event that was already picked up, and another run\'s rows, alone', async () => {
    call.mockImplementationOnce(async () => {
      const out = credit()
      tables.hunt_outbox[0].status = 'done'
      tables.hunt_progress.push({ run_id: 'run-2', mission_key: 'stop-2', credited_claim_id: 'c-9', disposition: 'credited' })
      return out
    })
    expect(await guard()).toEqual({ step: 'voided' })
    expect(tables.hunt_outbox).toHaveLength(1)
    expect(tables.hunt_progress).toEqual([{ run_id: 'run-2', mission_key: 'stop-2', credited_claim_id: 'c-9', disposition: 'credited' }])
  })

  it('when the credit cannot be removed, says the credit stands and writes nothing else', async () => {
    failWrites = new Set(['delete:hunt_progress'])
    expect(await guard()).toEqual({ step: 'answered', out: { result: 'credited', claimId: 'c-1', replayed: false } })
    expect(writes).toEqual([])
    expect(tables.hunt_progress).toHaveLength(1)
    expect(console.error).toHaveBeenCalled()
  })

  it('still reports the void when a follow-up write fails, and logs which one', async () => {
    failWrites = new Set(['insert:hunt_audit'])
    expect(await guard()).toEqual({ step: 'voided' })
    expect(tables.hunt_progress).toEqual([])
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('one follow-up write failed'), expect.objectContaining({ step: 'audit' }))
  })

  it.each([
    ['the Hunt ended in that instant', { data: { result: 'hunt_not_live' }, error: null }],
    ['the partner left in that instant', { data: { result: 'venue_not_active' }, error: null }],
    ['the question failed', { data: null, error: { message: 'down' } }],
  ])('voids when the command\'s rule cannot be told (%s)', async (_name, answer) => {
    rpc.mockResolvedValue(answer)
    expect(await guard()).toEqual({ step: 'voided' })
  })
})

describe('the same suspension once the command reads the Space itself (20270402120100 installed)', () => {
  it('keeps the credit: the command read the Space under its own lock, so the visit came first', async () => {
    onSpaceRead = (n) => { if (n === 2) suspend() }
    rpc.mockResolvedValue(newer)
    expect(await guard()).toEqual({ step: 'answered', out: { result: 'credited', claimId: 'c-1', replayed: false } })
    expect(writes).toEqual([])
    expect(tables.hunt_progress).toHaveLength(1)
  })
})

describe('what the guard cannot see', () => {
  it('a Space read that fails after the credit is tried once more, then the credit stands and is logged', async () => {
    onSpaceRead = (n) => { if (n === 2) failReads = { spaces: 1 } }
    expect((await guard()).step).toBe('answered')
    expect(spaceReads).toBe(3)
    spaceReads = 0
    onSpaceRead = (n) => { if (n === 2) failReads = { spaces: 2 } }
    expect((await guard()).step).toBe('answered')
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('could not be read afterwards'), expect.anything())
  })

  it('a suspension lifted again between the two reads leaves the credit in place', async () => {
    call.mockImplementationOnce(async () => { suspend(); const out = credit(); tables.spaces[0].status = 'active'; return out })
    expect((await guard()).step).toBe('answered')
    expect(writes).toEqual([])
  })
})
