// CREW SPACE TOOLS FOLLOW THE OWNER (LIVE-2901, R8). The sync: a no-op with the switch off, a grant for a
// billed Crew owner, a clear when they stop, idempotent, and never thrown into the caller.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  profile: null as Record<string, unknown> | null,
  spaces: [] as { id: string; entitlements: unknown; owner_profile_id: string }[],
  writes: [] as { id: string; entitlements: Record<string, unknown> }[],
  clientCalls: 0,
  failRead: false,
  /** Runs once, right before the next CAS write lands: a concurrent writer racing the sync. */
  raceOnce: null as null | (() => void),
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => {
    state.clientCalls += 1
    // A tiny chainable PostgREST stand-in: filters collect, the terminal call resolves.
    const builder = (table: string, mode: 'select' | 'update', values?: Record<string, unknown>) => {
      const filters: [string, unknown][] = []
      const rows = () =>
        state.spaces.filter((s) =>
          filters.every(([k, v]) => {
            const cell = (s as Record<string, unknown>)[k]
            if (k === 'entitlements') return v === null ? cell == null : JSON.stringify(cell) === v
            return cell === v
          }),
        )
      const run = async () => {
        if (table === 'profiles') {
          return state.failRead ? { data: null, error: { message: 'down' } } : { data: state.profile, error: null }
        }
        if (mode === 'select') return { data: rows(), error: null }
        if (state.raceOnce) {
          const race = state.raceOnce
          state.raceOnce = null
          race()
        }
        const hit = rows()
        for (const s of hit) {
          s.entitlements = values!.entitlements
          state.writes.push({ id: s.id, entitlements: values!.entitlements as Record<string, unknown> })
        }
        return { data: hit.map((s) => ({ id: s.id })), error: null }
      }
      const q = {
        eq: (k: string, v: unknown) => (filters.push([k, v]), q),
        is: (k: string, v: unknown) => (filters.push([k, v]), q),
        limit: () => q,
        select: () => q,
        maybeSingle: async () => {
          const r = await run()
          return { data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data, error: r.error }
        },
        then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => run().then(ok, ko),
      }
      return q
    }
    return {
      from: (table: string) => ({
        select: () => builder(table, 'select'),
        update: (values: Record<string, unknown>) => builder(table, 'update', values),
      }),
    }
  },
}))

import { CREW_SPACE_TOOLS_FLAG } from './billed-crew'
import { CREW_SPACE_ENTITLEMENT_KEYS } from './plans'
import { nextEntitlementsWithCrew, syncCrewSpaceEntitlements } from './crew-space-sync'

const CREW_BLOB = Object.fromEntries(CREW_SPACE_ENTITLEMENT_KEYS.map((k) => [k, true]))

beforeEach(() => {
  state.profile = { membership_tier: 'crew', membership_payment_status: 'active' }
  state.spaces = [{ id: 's1', owner_profile_id: 'p1', entitlements: { billing: { crm: true }, reviews: false } }]
  state.writes = []
  state.clientCalls = 0
  state.failRead = false
  state.raceOnce = null
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('nextEntitlementsWithCrew (pure)', () => {
  it('sets the namespace and copies every other key through', () => {
    const next = nextEntitlementsWithCrew({ billing: { crm: true }, reviews: false }, CREW_SPACE_ENTITLEMENT_KEYS)
    expect(next).toEqual({ billing: { crm: true }, reviews: false, crew: CREW_BLOB })
  })

  it('returns null when the blob already matches (idempotent)', () => {
    expect(nextEntitlementsWithCrew({ crew: CREW_BLOB }, CREW_SPACE_ENTITLEMENT_KEYS)).toBeNull()
    expect(nextEntitlementsWithCrew({ billing: {} }, [])).toBeNull()
    expect(nextEntitlementsWithCrew(null, [])).toBeNull()
  })

  it('removes the namespace when the target is empty', () => {
    expect(nextEntitlementsWithCrew({ crew: CREW_BLOB, billing: { crm: true } }, [])).toEqual({ billing: { crm: true } })
  })
})

describe('syncCrewSpaceEntitlements', () => {
  it('is a no-op with the switch off: no client, no read, no write', async () => {
    vi.stubEnv(CREW_SPACE_TOOLS_FLAG, '')
    expect(await syncCrewSpaceEntitlements('p1')).toEqual({ ok: true, reason: 'flag_off' })
    expect(state.clientCalls).toBe(0)
    expect(state.writes).toEqual([])
  })

  it('grants the Crew tools to a billed Crew owner, and writes nothing the second time', async () => {
    vi.stubEnv(CREW_SPACE_TOOLS_FLAG, 'on')
    expect(await syncCrewSpaceEntitlements('p1')).toMatchObject({ ok: true, billedCrew: true, written: 1 })
    expect(state.writes[0]).toEqual({
      id: 's1',
      entitlements: { billing: { crm: true }, reviews: false, crew: CREW_BLOB },
    })
    state.spaces[0].entitlements = state.writes[0].entitlements
    state.writes = []
    expect(await syncCrewSpaceEntitlements('p1')).toMatchObject({ ok: true, written: 0 })
    expect(state.writes).toEqual([])
  })

  it('clears the Crew tools when the owner stops paying, and never grants a comp', async () => {
    vi.stubEnv(CREW_SPACE_TOOLS_FLAG, 'on')
    state.spaces[0].entitlements = { crew: CREW_BLOB, billing: { crm: true } }
    state.profile = { membership_tier: 'free', membership_payment_status: 'canceled' }
    expect(await syncCrewSpaceEntitlements('p1')).toMatchObject({ ok: true, billedCrew: false, written: 1 })
    expect(state.writes[0].entitlements).toEqual({ billing: { crm: true } })

    state.writes = []
    state.spaces[0].entitlements = {}
    state.profile = { membership_tier: 'crew', membership_payment_status: null }
    expect(await syncCrewSpaceEntitlements('p1')).toMatchObject({ ok: true, billedCrew: false, written: 0 })
    expect(state.writes).toEqual([])
  })

  it('never overwrites a concurrent plan change: the CAS loses, re-reads and keeps the new billing', async () => {
    vi.stubEnv(CREW_SPACE_TOOLS_FLAG, 'on')
    state.raceOnce = () => {
      state.spaces[0].entitlements = { billing: { crm: true, program: true }, reviews: false }
    }
    expect(await syncCrewSpaceEntitlements('p1')).toMatchObject({ ok: true, written: 1 })
    expect(state.spaces[0].entitlements).toEqual({
      billing: { crm: true, program: true },
      reviews: false,
      crew: CREW_BLOB,
    })
  })

  it('fails safe: an unreadable profile writes nothing and does not throw', async () => {
    vi.stubEnv(CREW_SPACE_TOOLS_FLAG, 'on')
    state.failRead = true
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await syncCrewSpaceEntitlements('p1')).toEqual({ ok: false, reason: 'error' })
    expect(state.writes).toEqual([])
    spy.mockRestore()
  })
})
