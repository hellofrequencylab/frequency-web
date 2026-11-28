import { describe, it, expect, beforeEach, vi } from 'vitest'

// SCAN-1387: the table half of winning a deal. A deal is won once, lands in its Space's won stage,
// and the payer is found by profile, by the owner of the Space they bought for, or by email.

type Row = Record<string, unknown>
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  updates: [] as Row[],
  inserts: [] as { table: string; row: Row }[],
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      let rows = [...(h.tables[table] ?? [])]
      let patch: Row | null = null
      const c: Record<string, unknown> = {
        select: () => c,
        order: () => c,
        limit: () => c,
        eq: (k: string, v: unknown) => ((rows = rows.filter((r) => r[k] === v)), c),
        neq: (k: string, v: unknown) => ((rows = rows.filter((r) => r[k] !== v)), c),
        update: (row: Row) => ((patch = row), c),
        insert: async (row: Row) => (h.inserts.push({ table, row }), { error: null }),
        maybeSingle: async () => ({ data: rows[0] ?? null }),
        then: (resolve: (v: { data: Row[]; error: null }) => unknown) => {
          if (patch) {
            h.updates.push(patch)
            for (const r of rows) Object.assign(r, patch)
          }
          return resolve({ data: rows, error: null })
        },
      }
      return c
    },
  }),
}))

import { closeDealAsWon, findOpenDealForPayer } from './pipeline'

beforeEach(() => {
  h.updates.length = 0
  h.inserts.length = 0
  h.tables = {
    crm_deals: [
      { id: 'd1', space_id: 'root', status: 'open', value: 0, title: 'Sam', profile_id: null, contact_id: 'k1' },
      { id: 'd2', space_id: 'root', status: 'open', value: 0, title: 'Ana', profile_id: 'p-owner', contact_id: null },
      { id: 'd3', space_id: 'other', status: 'open', value: 0, title: 'Elsewhere', profile_id: 'p1', contact_id: null },
    ],
    crm_stages: [{ id: 's-won', space_id: 'root', kind: 'won' }],
    contacts: [{ id: 'k1', space_id: 'root', email: 'sam@example.com' }],
    spaces: [{ id: 'space-9', owner_profile_id: 'p-owner' }],
  }
})

describe('findOpenDealForPayer', () => {
  it('finds the deal by the contact email, whatever its case', async () => {
    expect((await findOpenDealForPayer('root', { email: 'Sam@Example.com' }))?.id).toBe('d1')
  })
  it('finds the deal by the owner of the Space they bought for', async () => {
    expect((await findOpenDealForPayer('root', { ownerOfSpaceId: 'space-9' }))?.id).toBe('d2')
  })
  it('never reaches into another Space, and is null with nobody to match', async () => {
    expect(await findOpenDealForPayer('root', { profileIds: ['p1'] })).toBeNull()
    expect(await findOpenDealForPayer('root', {})).toBeNull()
  })
})

describe('closeDealAsWon', () => {
  it('moves the deal to the won stage, sets the value and leaves the note', async () => {
    expect(await closeDealAsWon('d1', { value: 441, note: 'Paid $441.00' })).toBe(true)
    expect(h.updates[0]).toMatchObject({ status: 'won', stage_id: 's-won', value: 441 })
    expect(h.inserts[0]).toMatchObject({ table: 'crm_activities', row: { deal_id: 'd1', space_id: 'root', kind: 'note', body: 'Paid $441.00' } })
  })
  it('does nothing the second time', async () => {
    await closeDealAsWon('d1', { note: 'first' })
    expect(await closeDealAsWon('d1', { note: 'again' })).toBe(false)
    expect(h.updates).toHaveLength(1)
    expect(h.inserts).toHaveLength(1)
  })
})
