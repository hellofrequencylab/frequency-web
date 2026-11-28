import { describe, it, expect, beforeEach, vi } from 'vitest'

// SCAN-1391 (owner ruling 2026-11-28, "People, plus Vera drafting"): a lead can be handed to Vera, the
// system account, and she drafts its next touch for a person to approve. The draft action writes
// nothing and sends nothing, and only works on a lead she holds.

const h = vi.hoisted(() => ({
  updates: [] as Record<string, unknown>[],
  writes: [] as string[],
  deal: null as Record<string, unknown> | null,
  signals: [] as Record<string, unknown>[],
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      const c: Record<string, unknown> = {
        select: () => c,
        eq: () => (c.pendingUpdate ? Promise.resolve({ error: null }) : c),
        update: (row: Record<string, unknown>) => {
          h.updates.push(row)
          h.writes.push(`update:${table}`)
          c.pendingUpdate = true
          return c
        },
        insert: async () => {
          h.writes.push(`insert:${table}`)
          return { error: null }
        },
        maybeSingle: async () => ({ data: { space_id: 'root-space' } }),
      }
      return c
    },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: vi.fn(async () => ({ id: 'me' })) }))
vi.mock('@/lib/admin/guard', () => ({ authorizeAction: vi.fn(async () => ({ id: 'me' })) }))
vi.mock('@/lib/spaces/store', () => ({ loadRootSpaceId: vi.fn(async () => 'root-space') }))
vi.mock('@/lib/spaces/membership', () => ({ listSpaceTeam: vi.fn(async () => [{ profileId: 'daniel', name: 'Daniel' }]) }))
vi.mock('@/lib/crm/deal-won', () => ({ markDealWon: vi.fn() }))
vi.mock('@/lib/crm/pipeline', () => ({
  getVeraHolder: vi.fn(async () => ({ profileId: 'vera', name: 'Vera' })),
  getDeal: vi.fn(async () => h.deal),
  getStages: vi.fn(async () => [{ id: 's1', name: 'New lead', kind: 'open', sort_order: 0 }]),
}))
vi.mock('@/lib/crm/interactions', () => ({
  listInteractionsForPerson: vi.fn(async () => [
    { id: 'i1', spaceId: null, channel: 'email', direction: 'outbound', summary: 'Doors open Jan 1', body: null, source: 'engagement', occurredAt: new Date(Date.now() - 9 * 86_400_000).toISOString() },
    { id: 'i2', spaceId: 'another-space', channel: 'email', direction: 'outbound', summary: 'Not ours', body: null, source: 'engagement', occurredAt: new Date().toISOString() },
  ]),
}))
vi.mock('@/lib/ai/vera/today', () => ({
  draftHeldLeadNextTouch: vi.fn(async (signal: Record<string, unknown>) => {
    h.signals.push(signal)
    return 'Check back in with Sam.'
  }),
}))

import { draftNextTouch, updateDeal } from './actions'

beforeEach(() => {
  h.updates.length = 0
  h.writes.length = 0
  h.signals.length = 0
  h.deal = { id: 'd1', title: 'Sam Rivera', contact_name: 'Sam Rivera', contact_id: 'k1', profile_id: null, stage_id: 's1', member: null, veraHolds: true }
})

describe('Vera holds a lead (SCAN-1391)', () => {
  it('lets a deal be handed to Vera, who is not on the Space team', async () => {
    expect(await updateDeal('d1', { ownerId: 'vera' })).not.toHaveProperty('error')
    expect(h.updates[0]).toMatchObject({ owner_id: 'vera' })
  })

  it('still refuses a stranger', async () => {
    expect(await updateDeal('d1', { ownerId: 'stranger' })).toEqual({ error: 'Pick someone on the team.' })
  })

  it('drafts from the first name, the stage and Frequency touches only, and writes nothing', async () => {
    expect(await draftNextTouch('d1')).toEqual({ data: { draft: 'Check back in with Sam.' } })
    expect(h.signals[0]).toEqual({ name: 'Sam', stage: 'New lead', recent: ['To them: Doors open Jan 1'], daysSinceTouch: 9 })
    expect(h.writes).toEqual([])
  })

  it('will not draft for a lead a person holds, or one that is not on this pipeline', async () => {
    h.deal = { ...h.deal!, veraHolds: false }
    expect(await draftNextTouch('d1')).toEqual({ error: 'Hand this lead to Vera first.' })
    h.deal = null
    expect(await draftNextTouch('d1')).toEqual({ error: 'That card is not on this pipeline.' })
    expect(h.signals).toHaveLength(0)
  })
})
