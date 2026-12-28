import { beforeEach, describe, expect, it, vi } from 'vitest'

// SEC-075: a capped read of profiles or sign-in records is never treated as the whole list.

vi.mock('server-only', () => ({}))
vi.mock('react', () => ({ cache: <T,>(fn: T) => fn }))

const state = vi.hoisted(() => ({ profilePages: 0, userPages: 0 }))
const PAGE = 1000

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (table === 'team_members') return { select: async () => ({ data: [], error: null }) }
      return {
        select: () => ({
          order: () => ({
            range: async (from: number) => {
              const page = from / PAGE
              const n = page < state.profilePages ? PAGE : 0
              return { data: Array.from({ length: n }, (_, i) => ({ id: `p${page}-${i}`, auth_user_id: `u${page}-${i}`, handle: null, is_system: false, web_role: null })), error: null }
            },
          }),
        }),
      }
    },
    auth: {
      admin: {
        listUsers: async ({ page }: { page: number }) => {
          const n = page <= state.userPages ? PAGE : 0
          return { data: { users: Array.from({ length: n }, (_, i) => ({ id: `u${page - 1}-${i}`, email: 'a@example.org', email_confirmed_at: null, phone_confirmed_at: null })) }, error: null }
        },
      },
    },
  }),
}))

import { loadPeopleClasses } from './people'

describe('loadPeopleClasses (SEC-075)', () => {
  beforeEach(() => { state.profilePages = 1; state.userPages = 1 })

  it('reads a list that ends on a short page as whole', async () => {
    const r = await loadPeopleClasses()
    expect(r.byProfile.size).toBe(PAGE)
    expect(r.signInsRead).toBe(true)
  })

  it('refuses a profile list that stopped at the page cap', async () => {
    state.profilePages = 50
    await expect(loadPeopleClasses()).rejects.toThrow(/partial list/)
  })

  it('counts a sign-in read that stopped at the page cap as not read', async () => {
    state.userPages = 50
    const r = await loadPeopleClasses()
    expect(r.signInsRead).toBe(false)
  })
})
