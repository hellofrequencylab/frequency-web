import { beforeEach, describe, expect, it, vi } from 'vitest'

// SEC-073: the top-role check and the staff-role write were separate requests. A Janitor making someone
// Owner between an Admin's check and the Admin's write had that grant overwritten or removed. Now a
// non-Janitor write is bound to the team role it checked. The fake team row lets a Janitor grant land
// between the check (select) and the write, exactly the race Aikido flagged.

const h = vi.hoisted(() => ({
  caller: { id: 'admin-1', webRole: 'admin' } as { id: string; webRole: string },
  webRole: 'none' as string | null,
  team: 'marketer' as string | null,
  raceTo: null as string | null,
}))

vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => h.caller }))
vi.mock('@/lib/admin/audit', () => ({ logAdminAction: async () => {} }))
// The Roles grid gate (SEC-080) has its own tests in lib/admin/roles-gate.test.ts; here the caller
// passes it, so the fake tables only see the reads and writes this race is about.
vi.mock('@/lib/admin/roles-gate', () => ({ callerMayWriteRoles: async () => true }))

function race() {
  if (h.raceTo !== null) {
    h.team = h.raceTo
    h.raceTo = null
  }
}

function table(name: string) {
  const f: Record<string, unknown> = {}
  let op: 'select' | 'update' | 'delete' = 'select'
  let patch: Record<string, unknown> = {}
  const api: Record<string, unknown> = {}
  Object.assign(api, {
    select: () => api,
    eq: (k: string, v: unknown) => ((f[k] = v), api),
    maybeSingle: async () => ({
      data: name === 'profiles' ? { web_role: h.webRole } : h.team === null ? null : { role: h.team },
      error: null,
    }),
    update: (p: Record<string, unknown>) => ((op = 'update'), (patch = p), api),
    delete: () => ((op = 'delete'), api),
    insert: async (row: { role: string }) => {
      race()
      if (h.team !== null) return { error: { code: '23505', message: 'duplicate' } }
      h.team = row.role
      return { error: null }
    },
    upsert: async (row: { role: string }) => ((h.team = row.role), { error: null }),
    then: (resolve: (v: unknown) => unknown) => {
      if (name === 'profiles') {
        if (op === 'update') h.webRole = patch.web_role as string
        return Promise.resolve(resolve({ data: [{ id: 'x' }], error: null }))
      }
      race()
      const hit = !('role' in f) || f.role === h.team
      if (hit && op === 'update') h.team = patch.role as string
      if (hit && op === 'delete') h.team = null
      return Promise.resolve(resolve({ data: hit ? [{ profile_id: 'p' }] : [], error: null }))
    },
  })
  return api
}

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => table(t) }) }))

const { setStaffRole } = await import('./actions')
const TARGET = '11111111-1111-4111-8111-111111111111'

beforeEach(() => {
  h.caller = { id: 'admin-1', webRole: 'admin' }
  h.webRole = 'none'
  h.team = 'marketer'
  h.raceTo = null
})

describe('setStaffRole — an Owner grant landing mid-edit (SEC-073)', () => {
  it('an Admin changes a staff role when nothing raced', async () => {
    await setStaffRole(TARGET, 'analyst')
    expect(h.team).toBe('analyst')
  })

  it("an Admin's change does not overwrite an Owner grant that landed after the check", async () => {
    h.raceTo = 'owner'
    await expect(setStaffRole(TARGET, 'analyst')).rejects.toThrow(/changed while you were editing/)
    expect(h.team).toBe('owner')
  })

  it("an Admin's removal does not remove an Owner grant that landed after the check", async () => {
    h.raceTo = 'owner'
    await expect(setStaffRole(TARGET, null)).rejects.toThrow(/changed while you were editing/)
    expect(h.team).toBe('owner')
  })

  it("an Admin's first grant does not overwrite an Owner row created after the check", async () => {
    h.team = null
    h.raceTo = 'owner'
    await expect(setStaffRole(TARGET, 'marketer')).rejects.toThrow(/changed while you were editing/)
    expect(h.team).toBe('owner')
  })

  it('the Janitor still writes outright', async () => {
    h.caller = { id: 'jan-1', webRole: 'janitor' }
    h.team = 'owner'
    await setStaffRole(TARGET, 'admin')
    expect(h.team).toBe('admin')
  })
})
