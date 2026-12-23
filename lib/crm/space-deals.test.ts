import { describe, it, expect, beforeEach, vi } from 'vitest'

// SCAN-1390: a Space's own board can add and move deals. Both writes are manage-gated and bound to the
// Space: a non-manager writes nothing, and a deal or stage id from another Space moves nothing.

type Row = Record<string, unknown>
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  inserts: [] as { table: string; row: Row }[],
  won: [] as { dealId: string; opts: Row }[],
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      let rows = [...(h.tables[table] ?? [])]
      let patch: Row | null = null
      let inserted: Row | null = null
      const c: Record<string, unknown> = {
        select: () => c,
        eq: (k: string, v: unknown) => ((rows = rows.filter((r) => r[k] === v)), c),
        update: (row: Row) => ((patch = row), c),
        insert: (row: Row) => {
          inserted = { id: 'new-deal', ...row }
          h.inserts.push({ table, row })
          return c
        },
        maybeSingle: async () => ({ data: inserted ?? rows[0] ?? null, error: null }),
        then: (resolve: (v: { data: Row[]; error: null }) => unknown) => {
          if (patch) for (const r of rows) Object.assign(r, patch)
          return resolve({ data: rows, error: null })
        },
      }
      return c
    },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: vi.fn(async () => ({ id: 'me', webRole: 'member' })) }))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: vi.fn(async () => ({ id: 'space-1', slug: 'demo', status: 'active' })) }))
vi.mock('@/lib/spaces/entitlements', () => ({
  resolveSpaceManageAccess: vi.fn(async () => ({ canManage: true, staffViewing: false })),
  getSpaceCapabilities: vi.fn(async () => ({ role: 'admin', canEditProfile: true })),
}))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: vi.fn(() => true) }))
vi.mock('@/lib/crm/pipeline', () => ({
  getStages: vi.fn(async () => [
    { id: 's-open', name: 'New', kind: 'open', sort_order: 0 },
    { id: 's-won', name: 'Won', kind: 'won', sort_order: 1 },
  ]),
}))
vi.mock('@/lib/crm/deal-won', () => ({
  markDealWon: vi.fn(async (dealId: string, opts: Row) => {
    h.won.push({ dealId, opts })
    return true
  }),
}))

import { resolveSpaceManageAccess } from '@/lib/spaces/entitlements'
import { createSpaceDeal, moveSpaceDeal } from './stages'

beforeEach(() => {
  h.inserts.length = 0
  h.won.length = 0
  vi.mocked(resolveSpaceManageAccess).mockResolvedValue({ canManage: true, staffViewing: false })
  h.tables = {
    crm_stages: [
      { id: 's-open', space_id: 'space-1', kind: 'open' },
      { id: 's-two', space_id: 'space-1', kind: 'open' },
      { id: 's-won', space_id: 'space-1', kind: 'won' },
      { id: 's-foreign', space_id: 'space-2', kind: 'open' },
    ],
    crm_deals: [
      { id: 'd1', space_id: 'space-1', stage_id: 's-open', status: 'open' },
      { id: 'd-foreign', space_id: 'space-2', stage_id: 's-foreign', status: 'open' },
    ],
  }
})

describe('moveSpaceDeal', () => {
  it('moves a deal to another stage of the same Space', async () => {
    expect(await moveSpaceDeal('demo', 'd1', 's-two')).not.toHaveProperty('error')
    expect(h.tables.crm_deals![0]).toMatchObject({ stage_id: 's-two', status: 'open', closed_at: null })
  })

  it('sends a move into Won through the one place a deal is won', async () => {
    await moveSpaceDeal('demo', 'd1', 's-won')
    expect(h.won).toEqual([{ dealId: 'd1', opts: { stageId: 's-won', by: 'me' } }])
  })

  it('refuses a stage or a deal from another Space, and moves nothing', async () => {
    expect(await moveSpaceDeal('demo', 'd1', 's-foreign')).toEqual({ error: 'That stage is not part of this pipeline.' })
    expect(await moveSpaceDeal('demo', 'd-foreign', 's-two')).toEqual({ error: 'That deal is not part of this pipeline.' })
    expect(h.tables.crm_deals!.map((d) => d.stage_id)).toEqual(['s-open', 's-foreign'])
  })

  it('refuses someone who cannot manage the Space', async () => {
    vi.mocked(resolveSpaceManageAccess).mockResolvedValue({ canManage: false, staffViewing: true })
    expect(await moveSpaceDeal('demo', 'd1', 's-two')).toEqual({ error: 'You do not have permission to edit this pipeline.' })
    expect(h.tables.crm_deals![0]!.stage_id).toBe('s-open')
  })
})

describe('createSpaceDeal', () => {
  it('adds a deal to the first open stage, stamped with the Space and held by the caller', async () => {
    const res = await createSpaceDeal('demo', { title: '  Sam   Rivera ', value: 200 })
    expect(res).toEqual({ data: { id: 'new-deal' } })
    expect(h.inserts[0]).toMatchObject({
      table: 'crm_deals',
      row: { space_id: 'space-1', title: 'Sam Rivera', value: 200, stage_id: 's-open', status: 'open', owner_id: 'me' },
    })
  })

  it('needs a title, a stage of this Space, and manage access', async () => {
    expect(await createSpaceDeal('demo', { title: '  ' })).toEqual({ error: 'A deal needs a title.' })
    expect(await createSpaceDeal('demo', { title: 'Sam', stageId: 's-foreign' })).toEqual({ error: 'That stage is not part of this pipeline.' })
    vi.mocked(resolveSpaceManageAccess).mockResolvedValue({ canManage: false, staffViewing: false })
    expect(await createSpaceDeal('demo', { title: 'Sam' })).toEqual({ error: 'You do not have permission to edit this pipeline.' })
    expect(h.inserts).toHaveLength(0)
  })
})

describe('createSpaceDeal expected close (SCAN-1406)', () => {
  it('keeps a YYYY-MM-DD close day and drops anything else', async () => {
    await createSpaceDeal('demo', { title: 'Sam', expectedCloseDate: '2026-12-10' })
    expect(h.inserts[0]).toMatchObject({ table: 'crm_deals', row: { expected_close_date: '2026-12-10' } })
    await createSpaceDeal('demo', { title: 'Ana', expectedCloseDate: 'next tuesday' })
    expect(h.inserts[1]).toMatchObject({ table: 'crm_deals', row: { expected_close_date: null } })
  })
})
