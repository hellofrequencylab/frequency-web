import { beforeEach, expect, it, vi } from 'vitest'

// The counter's hand-out (mocked store; the same statement is raced on real PostgreSQL in
// test/local-db/checkin_admission.py).
const m = vi.hoisted(() => ({ caller: vi.fn(), caps: vi.fn(), row: {} as Record<string, unknown>, writes: 0 }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: m.caller }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async (id: string) => ({ id }) }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: m.caps }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from() {
      let patch: Record<string, unknown> | null = null
      const match: ((r: Record<string, unknown>) => boolean)[] = []
      const q = {
        select: () => q,
        update: (p: Record<string, unknown>) => { patch = p; return q },
        eq: (k: string, v: unknown) => { match.push((r) => r[k] === v); return q },
        is: (k: string) => { match.push((r) => r[k] == null); return q },
        async maybeSingle() {
          if (!match.every((f) => f(m.row))) return { data: null, error: null }
          if (patch) { Object.assign(m.row, patch); m.writes++ }
          return { data: { ...m.row }, error: null }
        },
        then: (f: (v: unknown) => unknown) => q.maybeSingle().then(({ error }) => f({ error })),
      }
      return q
    },
  }),
}))
import { writeRewardHandedOut } from './store'

beforeEach(() => {
  m.row = { id: 'r1', space_id: 'space-a', code: 'K7Q2MX', redeemed_at: null, redeemed_by: null }
  m.writes = 0
  m.caller.mockResolvedValue({ id: 'staff-a', webRole: 'none' })
  m.caps.mockImplementation(async (space: { id: string }, who: string) => ({ canEditProfile: who.endsWith(space.id.slice(-1)) }))
})

it('two counters handing out the same reward: one hands it out, the other hears it was already done', async () => {
  const results = await Promise.all([writeRewardHandedOut('space-a', 'k7q 2mx'), writeRewardHandedOut('space-a', 'K7Q2MX')])
  expect(results.sort()).toEqual(['already', 'done'])
  expect(m.writes).toBe(1)
})

it("a second Space's staff cannot hand it out by direct call, for either Space", async () => {
  m.caller.mockResolvedValue({ id: 'staff-b', webRole: 'none' })
  expect(await writeRewardHandedOut('space-a', 'K7Q2MX')).toBeNull()
  expect(await writeRewardHandedOut('space-b', 'K7Q2MX')).toBe('unknown')
  expect(m.writes).toBe(0)
})
