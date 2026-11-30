// FH-031V (owner ruling 2026-11-30): the finale counts when the host marks the player present at the
// door. Only a host mark on the player's own seat at the host Event sends door evidence, once, through
// the one claim command; a self check-in, a refusal or a missing binding credits nothing.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FinaleProjection } from './rally-finale'

type Row = Record<string, unknown>
let tables: Record<string, Row[]> = {}
const rpc = vi.hoisted(() => vi.fn())

function builder(table: string) {
  let filter = (r: Row) => !!r
  const q: Record<string, unknown> = {}
  const run = () => ({ data: (tables[table] ?? []).filter(filter), error: null })
  Object.assign(q, {
    select: () => q,
    eq: (c: string, v: unknown) => { const prev = filter; filter = (r) => prev(r) && r[c] === v; return q },
    limit: () => q,
    maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
    then: (res: (v: unknown) => unknown) => res(run()),
  })
  return q
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => builder(t), rpc }) }))

const EVENT = '11111111-2222-4333-8444-555555555555'
const finale = (over: Partial<Extract<FinaleProjection, { kind: 'finale' }>> = {}): FinaleProjection => ({
  kind: 'finale',
  event: { id: EVENT, title: 'Harbor Party', slug: 'harbor-party', startsAt: null },
  capacity: { capacity: 40, going: 12, spotsLeft: 28, isFull: false },
  admission: 'rsvp',
  attendance: 'host_marked',
  seat: { kind: 'rsvp', id: 'rsvp-1' },
  access: { allowed: true, via: 'rsvp' },
  ...over,
})

beforeEach(() => {
  vi.stubEnv('HUNTS_ENABLED', '1')
  vi.stubEnv('HUNTS_CLAIMS_ENABLED', '1')
  tables = {
    hunt_runs: [{ id: 'r1', hunt_id: 'h1', version_id: 'v1', subject_profile_id: 'p1' }],
    hunt_mission_placements: [{ version_id: 'v1', hunt_id: 'h1', mission_key: 'finale', placement_id: 'pl-event' }],
  }
  rpc.mockReset().mockResolvedValue({ data: { result: 'credited', claim_id: 'c1' }, error: null })
})
afterEach(() => vi.unstubAllEnvs())

const lib = () => import('./finale-credit')

describe('creditFinaleAtDoor', () => {
  it('sends the host mark as event_door evidence on the finale mission through its event placement', async () => {
    const { creditFinaleAtDoor, finaleIdempotencyKey } = await lib()
    expect(await creditFinaleAtDoor({ runId: 'r1', profileId: 'p1' }, finale())).toEqual({ step: 'credited' })
    expect(rpc).toHaveBeenCalledWith('hunt_claim_apply', expect.objectContaining({
      p_actor: 'p1', p_run_id: 'r1', p_mission_key: 'finale', p_placement_id: 'pl-event',
      p_evidence_id: `event-door:${EVENT}:rsvp:rsvp-1`, p_assurance: 'event_door',
      p_idempotency_key: finaleIdempotencyKey('r1', `event-door:${EVENT}:rsvp:rsvp-1`),
    }))
  })

  it('asks with the same key for the same mark, and reads a replay or a second credit as already', async () => {
    const { creditFinaleAtDoor, finaleIdempotencyKey } = await lib()
    expect(finaleIdempotencyKey('r1', 'e')).toBe(finaleIdempotencyKey('r1', 'e'))
    expect(finaleIdempotencyKey('r1', 'e')).not.toBe(finaleIdempotencyKey('r2', 'e'))
    rpc.mockResolvedValueOnce({ data: { result: 'credited', replayed: true }, error: null })
    expect(await creditFinaleAtDoor({ runId: 'r1', profileId: 'p1' }, finale())).toEqual({ step: 'already' })
    rpc.mockResolvedValueOnce({ data: { result: 'already_credited' }, error: null })
    expect(await creditFinaleAtDoor({ runId: 'r1', profileId: 'p1' }, finale())).toEqual({ step: 'already' })
  })

  it.each([
    ['a self check-in', finale({ attendance: 'self_checked_in' })],
    ['no mark at all', finale({ attendance: 'none' })],
    ['no seat', finale({ seat: null })],
    ['a Trail with no finale', { kind: 'none' } as FinaleProjection],
    ['no finale read', null],
  ])('credits nothing for %s', async (_label, projection) => {
    const { creditFinaleAtDoor } = await lib()
    expect(await creditFinaleAtDoor({ runId: 'r1', profileId: 'p1' }, projection)).toEqual({ step: 'no_door_mark' })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('credits nothing on another player\'s run or a version with no finale binding', async () => {
    const { creditFinaleAtDoor } = await lib()
    expect(await creditFinaleAtDoor({ runId: 'r1', profileId: 'someone-else' }, finale())).toEqual({ step: 'unreadable' })
    tables.hunt_mission_placements = []
    expect(await creditFinaleAtDoor({ runId: 'r1', profileId: 'p1' }, finale())).toEqual({ step: 'no_binding' })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('passes on a refusal from the claim command as refused', async () => {
    const { creditFinaleAtDoor } = await lib()
    rpc.mockResolvedValueOnce({ data: { result: 'outside_window' }, error: null })
    expect(await creditFinaleAtDoor({ runId: 'r1', profileId: 'p1' }, finale())).toEqual({ step: 'refused' })
  })

  it.each(['HUNTS_ENABLED', 'HUNTS_CLAIMS_ENABLED'])('with %s off nothing is read or sent', async (flag) => {
    const { creditFinaleAtDoor } = await lib()
    vi.stubEnv(flag, '')
    expect(await creditFinaleAtDoor({ runId: 'r1', profileId: 'p1' }, finale())).toEqual({ step: 'disabled' })
    expect(rpc).not.toHaveBeenCalled()
  })
})
