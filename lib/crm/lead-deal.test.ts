import { describe, it, expect, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
vi.mock('@/lib/crm/pipeline', () => ({ ensureSpaceStages: vi.fn(), getFirstOpenStage: vi.fn() }))

import { defaultLeadOwner } from './lead-deal'

// SCAN-1385: a new lead's deal lands held by the Space owner, else its first active admin.
function fakeDb(owner: string | null, admins: string[]) {
  return {
    from(table: string) {
      const c: Record<string, unknown> = {
        select: () => c,
        eq: () => c,
        order: () => c,
        maybeSingle: async () => ({ data: table === 'spaces' ? { owner_profile_id: owner } : null }),
        limit: async () => ({ data: admins.map((profile_id) => ({ profile_id })) }),
      }
      return c
    },
  }
}

describe('defaultLeadOwner (SCAN-1385)', () => {
  it('picks the Space owner', async () => {
    expect(await defaultLeadOwner(fakeDb('owner-1', ['admin-1']), 's1')).toBe('owner-1')
  })
  it('falls back to the first active admin when the Space has no owner', async () => {
    expect(await defaultLeadOwner(fakeDb(null, ['feargal']), 's1')).toBe('feargal')
  })
  it('is null when the Space has neither, and never throws', async () => {
    expect(await defaultLeadOwner(fakeDb(null, []), 's1')).toBeNull()
    expect(await defaultLeadOwner({ from: () => { throw new Error('down') } }, 's1')).toBeNull()
  })
})
