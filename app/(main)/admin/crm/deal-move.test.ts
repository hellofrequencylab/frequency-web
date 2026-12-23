import { beforeEach, describe, expect, it, vi } from 'vitest'

// The Console board and deal page move a deal by the rule a Space's board follows (lib/crm/deal-move.ts):
// the stage the person was looking at must still be the deal's stage.
type Row = Record<string, unknown>
const h = vi.hoisted(() => ({ deal: {} as Row, tasks: [] as Row[], started: 0, beforeWrite: null as null | (() => void) }))

// One deal row whose update applies when awaited, like a conditional UPDATE in PostgreSQL.
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      const filters: ((r: Row) => boolean)[] = []
      let patch: Row | null = null
      const stages: Row[] = [
        { id: 'booked', name: 'Call booked', kind: 'open', sort_order: 0, space_id: 'root' },
        { id: 'held', name: 'Call held', kind: 'open', sort_order: 1, space_id: 'root' },
        { id: 'won', name: 'Won', kind: 'won', sort_order: 2, space_id: 'root' },
        { id: 'lost', name: 'Lost', kind: 'lost', sort_order: 3, space_id: 'root' },
      ]
      const rows = () => (table === 'crm_deals' ? [h.deal] : table === 'crm_stages' ? stages : table === 'spaces' ? [{ id: 'root', type: 'root' }] : []).filter((r) => filters.every((f) => f(r)))
      const q: Record<string, unknown> = {
        select: () => q, order: () => q, limit: () => q, in: () => q, like: () => q,
        eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
        neq: (k: string, v: unknown) => (filters.push((r) => r[k] !== v), q),
        is: (k: string, v: unknown) => (filters.push((r) => (r[k] ?? null) === v), q),
        update: (row: Row) => ((patch = row), q),
        insert: async (row: Row | Row[]) => (h.tasks.push(...[row].flat()), { error: null }),
        maybeSingle: async () => ({ data: rows()[0] ? { ...rows()[0] } : null, error: null }),
        then: (resolve: (v: unknown) => unknown) => {
          if (patch && table === 'crm_deals') { h.beforeWrite?.(); h.beforeWrite = null }
          const matched = rows()
          if (patch) for (const row of matched) Object.assign(row, patch)
          return Promise.resolve({ data: matched, error: null }).then(resolve)
        },
      }
      return q
    },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'me' }) }))
vi.mock('@/lib/admin/guard', () => ({ authorizeAction: vi.fn(async () => ({ id: 'me' })) }))
vi.mock('@/lib/spaces/store', () => ({ loadRootSpaceId: async () => 'root' }))
vi.mock('@/lib/crm/frameworks', () => ({ startFrameworkForWonDeal: async () => { h.started++ } }))

import { authorizeAction } from '@/lib/admin/guard'
import { DEAL_MOVED } from '@/lib/crm/deal-move'
import { markCreatorCall, moveDeal } from './actions'

beforeEach(() => {
  Object.assign(h, { deal: { id: 'd1', space_id: 'root', stage_id: 'booked', status: 'open', title: 'Sam' }, tasks: [], started: 0, beforeWrite: null })
})

describe('a staff move', () => {
  it('moves a deal that is still where the page showed it', async () => {
    expect(await moveDeal('d1', 'held', 'booked')).not.toHaveProperty('error')
    expect(h.deal).toMatchObject({ stage_id: 'held', status: 'open', closed_at: null })
    expect(await moveDeal('d1', 'won', 'held')).not.toHaveProperty('error')
    expect(h.deal).toMatchObject({ stage_id: 'won', status: 'won' })
    expect(h.started).toBe(1)
  })
  it('from an old page changes nothing and says to refresh', async () => {
    Object.assign(h.deal, { stage_id: 'won', status: 'won' })
    for (const to of ['held', 'lost', 'won']) expect(await moveDeal('d1', to, 'booked')).toEqual({ error: DEAL_MOVED })
    expect(h.deal).toMatchObject({ stage_id: 'won', status: 'won' })
    expect(h.started).toBe(0)
  })
  it('lets one of two simultaneous moves through', async () => {
    const both = await Promise.all([moveDeal('d1', 'held', 'booked'), moveDeal('d1', 'lost', 'booked')])
    expect(both.filter((r) => 'error' in r)).toEqual([{ error: DEAL_MOVED }])
  })
  it('does not win a deal that moved between the check and the write', async () => {
    h.beforeWrite = () => { Object.assign(h.deal, { stage_id: 'lost', status: 'lost' }) }
    expect(await moveDeal('d1', 'won', 'booked')).toEqual({ error: DEAL_MOVED })
    expect(h.deal).toMatchObject({ stage_id: 'lost', status: 'lost' })
    expect(h.started).toBe(0)
  })
  it('treats no stage on screen as a place too', async () => {
    expect(await moveDeal('d1', 'held', null)).toEqual({ error: DEAL_MOVED })
    h.deal.stage_id = null
    expect(await moveDeal('d1', 'held', null)).not.toHaveProperty('error')
    expect(h.deal.stage_id).toBe('held')
  })
  it('refuses a caller who never says which stage they saw, and one who is not staff', async () => {
    expect(await moveDeal('d1', 'held', undefined as never)).toHaveProperty('error')
    vi.mocked(authorizeAction).mockRejectedValueOnce(new Error('no'))
    await expect(moveDeal('d1', 'held', 'booked')).rejects.toThrow('no')
    expect(h.deal.stage_id).toBe('booked')
  })
})

describe('Call held on a creator deal', () => {
  it('moves the deal and leaves one to-do, however many people press it', async () => {
    const both = await Promise.all([markCreatorCall('d1', 'held', 'booked'), markCreatorCall('d1', 'held', 'booked')])
    expect(both.filter((r) => 'error' in r)).toEqual([{ error: DEAL_MOVED }])
    expect(h.deal.stage_id).toBe('held')
    expect(h.tasks).toHaveLength(1)
  })
  it('from an old page writes nothing', async () => {
    Object.assign(h.deal, { stage_id: 'won', status: 'won' })
    expect(await markCreatorCall('d1', 'held', 'booked')).toEqual({ error: DEAL_MOVED })
    expect(h.tasks).toEqual([])
  })
})
