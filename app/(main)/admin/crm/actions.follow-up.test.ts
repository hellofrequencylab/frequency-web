import { describe, it, expect, beforeEach, vi } from 'vitest'

// SCAN-1379: a follow-up added on a deal can be handed to someone on the deal's Space team, and only
// to them (the id comes from a browser).

const h = vi.hoisted(() => {
  const inserts: Record<string, unknown>[] = []
  const admin = {
    from(table: string) {
      const c: Record<string, unknown> = {
        select: () => c,
        eq: () => c,
        insert: async (row: Record<string, unknown>) => {
          if (table === 'crm_tasks') inserts.push(row)
          return { error: null }
        },
        maybeSingle: async () => (table === 'crm_deals' ? { data: { space_id: 'root-space' } } : { data: null }),
      }
      return c
    },
  }
  return { inserts, admin }
})

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => h.admin }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: vi.fn(async () => ({ id: 'me' })) }))
vi.mock('@/lib/admin/guard', () => ({ authorizeAction: vi.fn(async () => ({ id: 'me' })) }))
vi.mock('@/lib/spaces/store', () => ({ loadRootSpaceId: vi.fn(async () => 'root-space') }))
vi.mock('@/lib/spaces/membership', () => ({
  listSpaceTeam: vi.fn(async () => [
    { profileId: 'daniel', name: 'Daniel' },
    { profileId: 'feargal', name: 'Feargal' },
  ]),
}))

import { addActivity } from './actions'

beforeEach(() => {
  h.inserts.length = 0
})

describe('addActivity follow-up holder (SCAN-1379)', () => {
  it('saves the teammate who will do it', async () => {
    const res = await addActivity({ dealId: 'd1', kind: 'task', body: 'Call Sam', assigneeProfileId: 'feargal' })
    expect(res).not.toHaveProperty('error')
    expect(h.inserts[0]).toMatchObject({ deal_id: 'd1', space_id: 'root-space', assignee_profile_id: 'feargal' })
  })

  it('refuses someone who is not on the team and saves nothing', async () => {
    const res = await addActivity({ dealId: 'd1', kind: 'task', body: 'Call Sam', assigneeProfileId: 'stranger' })
    expect(res).toEqual({ error: 'Pick someone on the team.' })
    expect(h.inserts).toHaveLength(0)
  })

  it('still saves a follow-up nobody holds yet', async () => {
    await addActivity({ dealId: 'd1', kind: 'task', body: 'Call Sam' })
    expect(h.inserts[0]).toMatchObject({ assignee_profile_id: null })
  })
})
