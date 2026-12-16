import { describe, expect, it, vi } from 'vitest'

// A TEAMMATE ALWAYS HAS A NAME (owner 2026-12-16). The picker reads names on the caller's session; a
// profile that session cannot read used to be offered as "A member of <Space>". It now takes its name
// from the team list of the Space that seats it.

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: (table: string) => ({
      select: () => ({
        in: async () =>
          table === 'spaces'
            ? { data: [{ id: 's1', name: 'Frequency', owner_profile_id: 'u1' }] }
            : { data: [{ id: 'u1', display_name: 'Daniel Tyack' }] }, // u2's profile is not readable here
      }),
    }),
  }),
}))
vi.mock('@/lib/spaces/membership', () => ({
  listSpaceMembers: async () => [
    { profileId: 'u1', status: 'active' },
    { profileId: 'u2', status: 'active' },
  ],
}))
vi.mock('@/lib/spaces/content-data', () => ({
  getSpaceTeam: async () => [
    { profileId: 'u1', name: 'Daniel Tyack' },
    { profileId: 'u2', name: 'Emily Rajcic' },
  ],
}))
vi.mock('@/lib/crm/tasks', () => ({ listTasks: vi.fn(), listTasksInPlans: vi.fn() }))
vi.mock('./plans-store', () => ({ listPlanShareRows: async () => [], listPlansSharedWith: vi.fn(), listSharedPlanIds: vi.fn() }))

import { assigneeChoicesForPlan } from './shared-tasks'

describe('who a project or to-do can go to', () => {
  it('names a teammate whose profile the session cannot read', async () => {
    const labels = (await assigneeChoicesForPlan('p1', 's1')).map((c) => c.label)
    expect(labels.some((l) => l.startsWith('Emily Rajcic'))).toBe(true)
    expect(labels.some((l) => l.startsWith('A member of'))).toBe(false)
  })
})
