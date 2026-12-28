import { beforeEach, describe, expect, it, vi } from 'vitest'

// SEC-081: submitting an already-public practice for review used to leave it public while pending.

const h = vi.hoisted(() => ({ writes: [] as Record<string, unknown>[] }))

vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => 'me', getCallerProfile: async () => null }))
vi.mock('@/lib/core/load-capabilities', () => ({ canCreate: async () => true }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => {
      const api: Record<string, unknown> = {}
      Object.assign(api, {
        select: () => api,
        eq: () => api,
        maybeSingle: async () => ({ data: { created_by: 'me' }, error: null }),
        update: (patch: Record<string, unknown>) => {
          h.writes.push(patch)
          return { eq: async () => ({ error: null }) }
        },
      })
      return api
    },
  }),
}))

const { submitToLibrary } = await import('./actions')

describe('SEC-081 a practice under review is not public', () => {
  beforeEach(() => {
    h.writes = []
  })

  it('SEC-081 submitting a practice takes it off the public library while pending', async () => {
    const res = await submitToLibrary('practice', '11111111-1111-4111-8111-111111111111')
    expect(res).not.toHaveProperty('error')
    expect(h.writes).toEqual([{ status: 'pending', is_public: false }])
  })
})
