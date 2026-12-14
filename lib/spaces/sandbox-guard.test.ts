import { beforeEach, describe, expect, it, vi } from 'vitest'

const rows: Record<string, { owner_profile_id: string | null; is_sandbox: boolean } | undefined> = {}
const bySlug: Record<string, string> = {}
let reads = 0
let fail = false

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: (col: string, val: string) => ({
          maybeSingle: async () => {
            reads++
            if (fail) return { data: null, error: { message: 'down' } }
            if (col === 'slug') return { data: bySlug[val] ? { id: bySlug[val] } : null, error: null }
            return { data: rows[val] ?? null, error: null }
          },
        }),
      }),
    }),
  }),
}))
vi.mock('@/lib/profiles/account-email', () => ({
  profileAccountEmail: async (id: string) => (id === 'owner-1' ? 'emily@frequencylocal.com' : null),
}))

import { isSandboxSpace, sandboxDeliveryAddress, sandboxRefusal, sandboxRefusalForSlug } from './sandbox-guard'
import { SANDBOX_OFF } from './sandbox'

describe('sandbox guards (LIVE-3782)', () => {
  beforeEach(() => {
    fail = false
    reads = 0
  })

  it('tells a sandbox from a real Space, and remembers the answer', async () => {
    rows['sb-1'] = { owner_profile_id: 'owner-1', is_sandbox: true }
    rows['real-1'] = { owner_profile_id: 'owner-2', is_sandbox: false }
    expect(await isSandboxSpace('sb-1')).toBe(true)
    expect(await isSandboxSpace('real-1')).toBe(false)
    expect(await isSandboxSpace('sb-1')).toBe(true)
    expect(reads).toBe(2)
    expect(await isSandboxSpace('')).toBe(false)
    expect(await isSandboxSpace(null)).toBe(false)
  })

  it('refuses with one plain sentence, by id or by slug', async () => {
    rows['sb-2'] = { owner_profile_id: 'owner-1', is_sandbox: true }
    bySlug['sandbox-emily'] = 'sb-2'
    expect(await sandboxRefusal('sb-2')).toBe(SANDBOX_OFF)
    expect(await sandboxRefusalForSlug('sandbox-emily')).toBe(SANDBOX_OFF)
    expect(await sandboxRefusalForSlug('nope')).toBeNull()
    expect(await sandboxRefusalForSlug(undefined)).toBeNull()
  })

  it('a failed read is not a sandbox (the caller fails on its own read)', async () => {
    fail = true
    expect(await isSandboxSpace('unknown-1')).toBe(false)
  })

  it('rewrites a sandbox send to its owner, and never to the original recipient', async () => {
    rows['sb-3'] = { owner_profile_id: 'owner-1', is_sandbox: true }
    rows['sb-4'] = { owner_profile_id: 'owner-9', is_sandbox: true }
    rows['real-2'] = { owner_profile_id: 'owner-2', is_sandbox: false }
    expect(await sandboxDeliveryAddress('sb-3', 'maya@example.test')).toBe('emily@frequencylocal.com')
    expect(await sandboxDeliveryAddress('sb-4', 'maya@example.test')).toBeNull()
    expect(await sandboxDeliveryAddress('real-2', 'guest@gmail.com')).toBe('guest@gmail.com')
    expect(await sandboxDeliveryAddress(null, 'guest@gmail.com')).toBe('guest@gmail.com')
  })
})
