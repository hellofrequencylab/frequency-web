import { beforeEach, describe, expect, it, vi } from 'vitest'

// A paying member a full Circle turned away. The line, its order and the races are the database's
// (test/local-db/circle_place_waits.py). Here: the app joins the line only on a full Circle, and the
// queued job adds the member once, keeps their turn when the place is gone, and never re-adds a leaver.
const s = vi.hoisted(() => ({
  paying: true,
  waiting: true,
  readFails: false,
  rows: [] as { profile_id: string; status: string }[],
  insertError: null as { code: string; message: string } | null,
  rpcError: null as { message: string } | null,
  rpc: [] as [string, Record<string, unknown>][],
  inserts: 0,
  enqueue: vi.fn(async (..._a: unknown[]) => ({ enqueued: true })),
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: async (name: string, args: Record<string, unknown>) => { s.rpc.push([name, args]); return { error: s.rpcError } },
    from: (table: string) => {
      let write: 'insert' | 'delete' | null = null
      const q = {
        select: () => q, eq: () => q, limit: () => q,
        insert: () => { write = 'insert'; return q },
        delete: () => { write = 'delete'; return q },
        maybeSingle: async () => {
          if (table === 'circle_place_waits') return { data: s.waiting ? { id: 'w1' } : null, error: s.readFails ? { message: 'down' } : null }
          if (table === 'space_memberships') return { data: s.paying ? { id: 'm1' } : null, error: null }
          if (table === 'space_membership_tiers') return { data: { space_id: 'space', circle_id: 'circle' }, error: null }
          if (table === 'circles') return { data: { id: 'circle', space_id: 'space' }, error: null }
          return { data: s.rows[0] ?? null, error: null }
        },
        then: (done: (v: unknown) => unknown) => {
          if (write === 'insert') {
            s.inserts += 1
            if (!s.insertError) s.rows.push({ profile_id: 'mia', status: 'active' })
            return Promise.resolve(done({ data: null, error: s.insertError }))
          }
          if (write === 'delete') s.rows = []
          return Promise.resolve(done({ data: [], error: null }))
        },
      }
      return q
    },
  }),
}))
vi.mock('@/lib/billing/crew-grants', () => ({ syncCrewEntitlement: async () => ({ granted: false, reason: 'free_tier' }) }))
vi.mock('@/lib/queue/outbox', () => ({ enqueue: s.enqueue }))
vi.mock('./store', () => ({ getSpaceById: vi.fn() }))
vi.mock('./entitlements', () => ({ getSpaceCapabilities: vi.fn() }))

import { syncTierCircleAccess } from './tier-circle'
import { runMembershipAccessSync } from './membership-access-retry'

const member = { spaceId: 'space', profileId: 'mia', tierId: 'tier' }
const job = { ...member, waitId: 'w1' }
const FULL = { code: 'P0001', message: 'circle_full' }

beforeEach(() => {
  Object.assign(s, { paying: true, waiting: true, readFails: false, rows: [], insertError: null, rpcError: null, rpc: [], inserts: 0 })
  s.enqueue.mockClear()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('a grant into a full Circle', () => {
  it('puts the member in line instead of retrying on a clock', async () => {
    s.insertError = FULL
    expect(await syncTierCircleAccess({ ...member, action: 'grant' })).toMatchObject({ granted: false, reason: 'circle_full' })
    expect(s.rpc).toEqual([['wait_for_circle_place', { _circle: 'circle', _profile: 'mia', _tier: 'tier' }]])
    expect(s.enqueue).not.toHaveBeenCalled()
  })

  it('queues the ordinary retry when the place in line could not be saved', async () => {
    s.insertError = FULL
    s.rpcError = { message: 'down' }
    await syncTierCircleAccess({ ...member, action: 'grant' })
    expect(s.enqueue).toHaveBeenCalledExactlyOnceWith('membership_access_sync', member, { maxAttempts: 8 })
    await expect(runMembershipAccessSync(member)).rejects.toThrow('not in line yet')
  })

  it('puts nobody in line when there was room', async () => {
    expect(await syncTierCircleAccess({ ...member, action: 'grant' })).toMatchObject({ granted: true })
    expect(s.rpc).toEqual([])
  })
})

describe('the job a freed place queues', () => {
  it('adds the member', async () => {
    await runMembershipAccessSync(job)
    expect(s.rows).toEqual([{ profile_id: 'mia', status: 'active' }])
  })

  it('does nothing once the wait is over, so a repeat cannot bring back someone who left', async () => {
    s.waiting = false
    await runMembershipAccessSync(job)
    expect(s.inserts).toBe(0)
    expect(s.rpc).toEqual([])
  })

  it('keeps their turn when someone else took the place first', async () => {
    s.insertError = FULL
    await runMembershipAccessSync(job)
    expect(s.rpc.map(([name]) => name)).toEqual(['wait_for_circle_place'])
  })

  it('passes the place on when they can never be added', async () => {
    s.insertError = { code: 'P0001', message: 'circle_removed' }
    await runMembershipAccessSync(job)
    expect(s.rpc).toEqual([['leave_circle_place_line', { _wait: 'w1' }]])
    s.rpc = []
    s.insertError = null
    s.paying = false
    await runMembershipAccessSync(job)
    expect(s.rows).toEqual([])
    expect(s.rpc).toEqual([['leave_circle_place_line', { _wait: 'w1' }]])
  })

  it('tries again when the line cannot be read', async () => {
    s.readFails = true
    await expect(runMembershipAccessSync(job)).rejects.toThrow('Could not read the wait')
    expect(s.inserts).toBe(0)
  })
})
