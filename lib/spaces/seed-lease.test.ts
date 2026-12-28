import { beforeEach, describe, expect, it, vi } from 'vitest'

// SEC-082: a re-seed holds a lease in spaces.preferences, and claimSpace waits for it.

const h = vi.hoisted(() => ({
  prefs: {} as Record<string, unknown>,
  claimed: false,
  refuse: false,
  orFilters: [] as string[],
}))

vi.mock('@/lib/spaces/store', () => ({
  patchSpacePreferences: async (_id: string, patch: Record<string, unknown>) => {
    if (h.refuse) return false
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) delete h.prefs[k]
      else h.prefs[k] = v
    }
    return true
  },
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => {
      const api: Record<string, unknown> = {}
      Object.assign(api, {
        select: () => api,
        update: () => api,
        eq: () => api,
        is: () => api,
        or: (f: string) => (h.orFilters.push(f), api),
        maybeSingle: async () => ({ data: h.claimed ? { claimed_at: '2026-12-28T00:00:00Z' } : { claimed_at: null }, error: null }),
      })
      return api
    },
  }),
}))
vi.mock('@/lib/spaces/membership', () => ({ addSpaceMember: async () => {}, removeSpaceMember: async () => {} }))
vi.mock('@/lib/pricing/crew-space-sync', () => ({ syncCrewSpaceEntitlements: async () => {} }))

const { acquireSeedLease, releaseSeedLease, SEED_LEASE_MS } = await import('./seed-lease')
const { claimSpace, noLiveSeedLease, SEED_LEASE_KEY } = await import('./claim')

describe('SEC-082 a re-seed holds the Space against a claim', () => {
  beforeEach(() => {
    h.prefs = {}
    h.claimed = false
    h.refuse = false
    h.orFilters = []
  })

  it('SEC-082 takes the lease on an unclaimed Space and releases it', async () => {
    const now = new Date('2026-12-28T20:00:00.000Z')
    expect(await acquireSeedLease('s1', now)).toBe('held')
    expect(h.prefs[SEED_LEASE_KEY]).toBe(new Date(now.getTime() + SEED_LEASE_MS).toISOString())
    await releaseSeedLease('s1')
    expect(h.prefs[SEED_LEASE_KEY]).toBeUndefined()
  })

  it('SEC-082 sees a claim that landed before the lease and lets go', async () => {
    h.claimed = true
    expect(await acquireSeedLease('s1')).toBe('claimed')
    expect(h.prefs[SEED_LEASE_KEY]).toBeUndefined()
  })

  it('SEC-082 refuses to seed when the lease cannot be written', async () => {
    h.refuse = true
    expect(await acquireSeedLease('s1')).toBe('unavailable')
  })

  it('SEC-082 the claim compare-and-set only matches with no live lease', async () => {
    await claimSpace('tok', 'p1')
    expect(h.orFilters).toHaveLength(1)
    expect(h.orFilters[0]).toBe(noLiveSeedLease(h.orFilters[0].match(/lt\."([^"]+)"/)![1]))
    expect(h.orFilters[0]).toContain(`preferences->>${SEED_LEASE_KEY}.is.null`)
  })
})
