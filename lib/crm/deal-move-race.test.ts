import { beforeEach, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const h = vi.hoisted(() => ({ deal: {} as Row, won: vi.fn(async () => true) }))
// One deal row whose update applies when awaited, like a conditional UPDATE in PostgreSQL.
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from(table: string) {
  const filters: [string, unknown][] = []
  let patch: Row | null = null
  const rows = () => (table === 'crm_deals' ? [h.deal] : [
    { id: 'proposal', space_id: 'space', kind: 'open' }, { id: 'lost', space_id: 'space', kind: 'lost' }, { id: 'won', space_id: 'space', kind: 'won' },
  ] as Row[]).filter(row => filters.every(([k, v]) => row[k] === v))
  const q = {
    select: () => q, eq: (k: string, v: unknown) => (filters.push([k, v]), q), update: (row: Row) => (patch = row, q),
    maybeSingle: async () => ({ data: rows()[0] ? { ...rows()[0] } : null, error: null }),
    then: (resolve: (v: unknown) => unknown) => {
      const matched = rows()
      if (patch) for (const row of matched) Object.assign(row, patch)
      return Promise.resolve({ data: matched, error: null }).then(resolve)
    },
  }
  return q
} }) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'me', webRole: 'member' }) }))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: async () => ({ id: 'space', slug: 'demo', status: 'active' }) }))
vi.mock('@/lib/spaces/entitlements', () => ({ resolveSpaceManageAccess: async () => ({ canManage: true }), getSpaceCapabilities: async () => ({ role: 'admin', canEditProfile: true }) }))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: () => true }))
vi.mock('@/lib/crm/pipeline', () => ({ getStages: vi.fn() }))
vi.mock('@/lib/crm/deal-won', () => ({ markDealWon: h.won }))
import { moveSpaceDeal } from './stages'

beforeEach(() => { h.deal = { id: 'd1', space_id: 'space', stage_id: 'new', status: 'open' }; h.won.mockClear() })

it('lets one of two simultaneous moves through and tells the other person to refresh', async () => {
  const results = await Promise.all([moveSpaceDeal('demo', 'd1', 'proposal', 'new'), moveSpaceDeal('demo', 'd1', 'lost', 'new')])
  expect(results.filter(r => 'error' in r)).toEqual([{ error: expect.stringContaining('Refresh') }])
  expect(h.deal.stage_id).toBe('proposal')
})
it('never reopens or wins a deal from a page that still shows its old stage', async () => {
  h.deal = { ...h.deal, stage_id: 'won', status: 'won' }
  expect(await moveSpaceDeal('demo', 'd1', 'proposal', 'new')).toHaveProperty('error')
  expect(await moveSpaceDeal('demo', 'd1', 'won', 'new')).toHaveProperty('error')
  expect(h.won).not.toHaveBeenCalled()
  expect(h.deal).toMatchObject({ stage_id: 'won', status: 'won' })
})
