import { describe, it, expect, beforeEach, vi } from 'vitest'

// SCAN-1407: a Space deal page writes through the Space's own gate. A caller who cannot manage the
// Space, or a deal from another Space, writes nothing; a to-do or a note is stamped with the Space.

type Row = Record<string, unknown>
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  inserts: [] as { table: string; row: Row }[],
  updates: [] as { table: string; row: Row; filters: Row }[],
  access: { spaceId: 'space-1', slug: 'demo' } as { spaceId: string; slug: string } | null,
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      let rows = [...(h.tables[table] ?? [])]
      const filters: Row = {}
      let patch: Row | null = null
      const c: Record<string, unknown> = {
        select: () => c,
        eq: (k: string, v: unknown) => ((filters[k] = v), (rows = rows.filter((r) => r[k] === v)), c),
        is: () => c,
        update: (row: Row) => ((patch = row), c),
        delete: () => c,
        insert: (row: Row) => (h.inserts.push({ table, row }), c),
        maybeSingle: async () => {
          const current = rows.find(row => Object.entries(filters).every(([k, v]) => row[k] === v))
          if (patch && current) {
            h.updates.push({ table, row: patch, filters })
            Object.assign(current, patch)
          }
          return { data: current ?? null, error: null }
        },
        then: (resolve: (v: { data: Row[]; error: null }) => unknown) => {
          if (patch) h.updates.push({ table, row: patch, filters })
          return resolve({ data: rows, error: null })
        },
      }
      return c
    },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: vi.fn(async () => ({ id: 'me' })) }))
vi.mock('@/lib/crm/stages', () => ({ resolveStageManagerAccess: vi.fn(async () => h.access) }))
vi.mock('@/lib/spaces/membership', () => ({
  listSpaceTeam: vi.fn(async () => [{ profileId: 'me', name: 'Me' }, { profileId: 'ana', name: 'Ana' }]),
}))
vi.mock('@/lib/crm/deal-meeting', () => ({ createCalendarEntryForDealMeeting: vi.fn(async () => true) }))
vi.mock('@/lib/crm/client-plan', () => ({ getClientPlanForDeal: vi.fn(async () => null) }))
vi.mock('@/lib/crm/frameworks', () => ({
  startFrameworkForDeal: vi.fn(async () => ({ error: 'not reached' })),
  saveFrameworkRoleHolders: vi.fn(),
  getWonFramework: vi.fn(async () => null),
}))
vi.mock('@/lib/crm/client-plan-template', () => ({ clientPlanFramework: vi.fn(async () => null), cleanRoleHolders: vi.fn() }))
vi.mock('@/lib/calendar/plan-activity-store', () => ({ recordPlanActivity: vi.fn() }))

import { addSpaceDealActivity, updateSpaceDeal, openSpaceClientPlan, spaceDealPath } from './space-deal-writes'
import { startFrameworkForDeal } from '@/lib/crm/frameworks'

beforeEach(() => {
  h.tables = { crm_deals: [{ id: 'd1', space_id: 'space-1', updated_at: '2026-12-01T00:00:00Z' }, { id: 'd-foreign', space_id: 'space-2' }] }
  h.inserts = []
  h.updates = []
  h.access = { spaceId: 'space-1', slug: 'demo' }
})

describe('a Space deal page (SCAN-1407)', () => {
  it('lives under the Space CRM', () => {
    expect(spaceDealPath('demo', 'd1')).toBe('/spaces/demo/crm/deals/d1')
  })

  it('stamps a to-do and a note with the Space', async () => {
    expect(await addSpaceDealActivity('demo', { dealId: 'd1', kind: 'task', body: 'Call back', assigneeProfileId: 'ana' })).toEqual({ data: undefined })
    expect(await addSpaceDealActivity('demo', { dealId: 'd1', kind: 'note', body: 'Met at the market' })).toEqual({ data: undefined })
    expect(h.inserts).toMatchObject([
      { table: 'crm_tasks', row: { deal_id: 'd1', space_id: 'space-1', assignee_profile_id: 'ana', title: 'Call back' } },
      { table: 'crm_activities', row: { deal_id: 'd1', space_id: 'space-1', kind: 'note' } },
    ])
  })

  it("refuses another Space's deal and a caller who cannot manage the Space", async () => {
    expect(await addSpaceDealActivity('demo', { dealId: 'd-foreign', kind: 'note', body: 'x' })).toEqual({ error: 'You do not have permission to edit this deal.' })
    expect(await updateSpaceDeal('demo', 'd-foreign', { title: 'x' })).toEqual({ error: 'You do not have permission to edit this deal.' })
    expect(await openSpaceClientPlan('demo', 'd-foreign')).toEqual({ error: 'You do not have permission to edit this deal.' })
    h.access = null
    expect(await updateSpaceDeal('demo', 'd1', { title: 'x' })).toEqual({ error: 'You do not have permission to edit this deal.' })
    expect(h.inserts).toHaveLength(0)
    expect(h.updates).toHaveLength(0)
    expect(startFrameworkForDeal).not.toHaveBeenCalled()
  })

  it('allows one simultaneous edit and rejects an old page on retry', async () => {
    const change = (title: string) => updateSpaceDeal('demo', 'd1', { title, expectedUpdatedAt: '2026-12-01T00:00:00Z' })
    const results = await Promise.all([change('A'), change('B')])
    expect(results.filter(result => 'error' in result)).toHaveLength(1)
    expect(await change('stale')).toMatchObject({ error: expect.stringContaining('Refresh') })
    expect(h.updates).toHaveLength(1)
    expect(h.updates[0]?.filters).toMatchObject({ space_id: 'space-1', updated_at: '2026-12-01T00:00:00Z' })
  })

  it('only hands a deal or a to-do to someone on the team, and binds the update to the Space', async () => {
    expect(await updateSpaceDeal('demo', 'd1', { ownerId: 'stranger' })).toEqual({ error: 'Pick someone on the team.' })
    expect(await addSpaceDealActivity('demo', { dealId: 'd1', kind: 'task', body: 'x', assigneeProfileId: 'stranger' })).toEqual({ error: 'Pick someone on the team.' })
    expect(await updateSpaceDeal('demo', 'd1', { title: '  New   name ', expectedCloseDate: 'soon' })).toEqual({ data: undefined })
    expect(h.updates).toMatchObject([
      { table: 'crm_deals', row: { title: 'New name', expected_close_date: null }, filters: { id: 'd1', space_id: 'space-1' } },
    ])
  })
})
