// LIVE-3344: a self-serve Space launch reaches Frequency's own Deals.
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const state = vi.hoisted(() => ({
  contact: { id: 'c1', email: 'sam@example.com', display_name: 'Sam Rivera' } as Record<string, unknown> | null,
  openDeals: [] as Record<string, unknown>[],
  tasks: [] as Record<string, unknown>[],
  inserts: [] as { table: string; rows: Record<string, unknown>[] }[],
  updates: [] as { table: string; row: Record<string, unknown> }[],
  created: [] as Record<string, unknown>[],
}))
function chain(table: string) {
  const q: Record<string, unknown> = {}
  const self = () => q
  Object.assign(q, {
    select: self, eq: self, is: self, like: self, order: self, limit: self,
    maybeSingle: async () => ({ data: table === 'contacts' ? state.contact : table === 'crm_deals' ? { owner_id: 'daniel' } : null }),
    then: (res: (v: unknown) => unknown) => Promise.resolve({ data: table === 'crm_deals' ? state.openDeals : table === 'crm_tasks' ? state.tasks : [] }).then(res),
  })
  return q
}
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      ...chain(table),
      update: (row: Record<string, unknown>) => { state.updates.push({ table, row }); return chain(table) },
      insert: async (rows: Record<string, unknown>[]) => { state.inserts.push({ table, rows }); return { error: null } },
    }),
  }),
}))
vi.mock('@/lib/crm/import/store', () => ({ getRootSpaceId: async () => 'root' }))
vi.mock('@/lib/crm/lead-deal', () => ({ createDealForCapturedLead: async (input: Record<string, unknown>) => { state.created.push(input); return 'd-new' } }))
vi.mock('@/lib/crm/lead-capture', () => ({ captureLead: async () => null }))
vi.mock('@/lib/crm/lead-notify', () => ({ resolveOwner: async () => null }))
vi.mock('@/lib/spaces/drip-enroll', () => ({ stopDripEnrollments: async () => undefined }))

import { onSpaceLaunched } from './creator-deal'

beforeEach(() => {
  state.contact = { id: 'c1', email: 'sam@example.com', display_name: 'Sam Rivera' }
  state.openDeals = []; state.tasks = []; state.inserts = []; state.updates = []; state.created = []
})

describe('a self-serve Space launch on the root pipeline (LIVE-3344)', () => {
  it('opens a deal named for the Space and leaves one to-do to say hi, sending nothing', async () => {
    await onSpaceLaunched({ profileId: 'p1', spaceName: 'Launch Audit Studio', spaceSlug: 'launch-audit-studio' })
    expect(state.created).toEqual([expect.objectContaining({ spaceId: 'root', contactId: 'c1', source: 'space_launch' })])
    expect(state.updates).toEqual([{ table: 'crm_deals', row: { title: 'Launch Audit Studio (launched by Sam Rivera)' } }])
    const tasks = state.inserts.filter((i) => i.table === 'crm_tasks').flatMap((i) => i.rows)
    expect(tasks).toHaveLength(1)
    expect(tasks[0]).toMatchObject({ space_id: 'root', deal_id: 'd-new', contact_id: 'c1', assignee_profile_id: 'daniel', status: 'open' })
    expect(String(tasks[0]!.title)).toBe('Say hi to Sam Rivera, who just launched Launch Audit Studio (/spaces/launch-audit-studio)')
  })
  it('reuses an open deal, and adds the to-do once', async () => {
    state.openDeals = [{ id: 'd-old', stage_id: 's2', owner_id: 'daniel' }]
    await onSpaceLaunched({ profileId: 'p1', spaceName: 'X', spaceSlug: 'x' })
    expect(state.created).toEqual([])
    expect(state.inserts.flatMap((i) => i.rows)).toEqual([expect.objectContaining({ deal_id: 'd-old' })])
    state.inserts = []; state.tasks = [{ id: 't1' }]
    await onSpaceLaunched({ profileId: 'p1', spaceName: 'X', spaceSlug: 'x' })
    expect(state.inserts).toEqual([])
  })
  it('adds nothing without a root contact', async () => {
    state.contact = null
    await onSpaceLaunched({ profileId: 'p1', spaceName: 'X', spaceSlug: 'x' })
    expect(state.created).toEqual([]); expect(state.inserts).toEqual([])
  })
})
