import { describe, it, expect, beforeEach, vi } from 'vitest'

// SCAN-1385: a deal's owner can be changed, and only to someone on the deal's Space team (the id
// comes from a browser).

const h = vi.hoisted(() => {
  const updates: Record<string, unknown>[] = []
  const admin = {
    from(table: string) {
      const c: Record<string, unknown> = {
        select: () => c,
        eq: () => (c.pendingUpdate ? Promise.resolve({ error: null }) : c),
        update: (row: Record<string, unknown>) => {
          if (table === 'crm_deals') updates.push(row)
          c.pendingUpdate = true
          return c
        },
        maybeSingle: async () => (table === 'crm_deals' ? { data: { space_id: 'root-space' } } : { data: null }),
      }
      return c
    },
  }
  return { updates, admin }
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

import { updateDeal } from './actions'

beforeEach(() => {
  h.updates.length = 0
})

describe('updateDeal owner (SCAN-1385)', () => {
  it('hands the deal to a teammate', async () => {
    const res = await updateDeal('d1', { ownerId: 'feargal' })
    expect(res).not.toHaveProperty('error')
    expect(h.updates[0]).toMatchObject({ owner_id: 'feargal' })
  })

  it('refuses someone who is not on the team and writes nothing', async () => {
    const res = await updateDeal('d1', { ownerId: 'stranger' })
    expect(res).toEqual({ error: 'Pick someone on the team.' })
    expect(h.updates).toHaveLength(0)
  })

  it('clears the owner when asked, and leaves it alone when not', async () => {
    await updateDeal('d1', { ownerId: null })
    expect(h.updates[0]).toMatchObject({ owner_id: null })
    await updateDeal('d1', { title: 'Renamed' })
    expect(h.updates[1]).not.toHaveProperty('owner_id')
  })
})
