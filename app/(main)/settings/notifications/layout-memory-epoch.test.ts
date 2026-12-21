import { beforeEach, expect, it, vi } from 'vitest'
import { myLayoutPreference } from './layout-memory'

// Re-enabling memory is new consent. The old review must stay stale even when both snapshots are empty.
const state = vi.hoisted(() => ({
  epoch: null as string | null, reads: 0, changeOnRead: 0, writes: [] as (string | null)[],
}))
vi.mock('next/headers', () => ({ headers: async () => new Headers({ host: 'frequencylocal.com' }) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/impersonation', () => ({ readImpersonation: async () => null }))
vi.mock('@/lib/consent/consent', () => ({
  hasConsent: async (_id: string, _scope: string, capture?: (epoch: string | null) => void) => {
    capture?.(state.epoch)
    return true
  },
}))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({
  auth: { getUser: async () => ({ data: { user: { id: 'auth' } } }) },
  from: () => ({ select: () => ({ eq: () => ({
    maybeSingle: async () => ({ data: { id: 'me' } }),
  }) }) }),
}) }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({
  from: () => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => {
      if (++state.reads === state.changeOnRead) state.epoch = 're-enabled'
      return { data: null }
    } }) }),
    async upsert(row: { write_epoch: string | null }) {
      state.writes.push(row.write_epoch)
      return { error: { code: '40001' } }
    },
  }),
}) }))

beforeEach(() => { Object.assign(state, { epoch: null, reads: 0, changeOnRead: 0, writes: [] }) })

it.each([0, 2])('rejects an old empty-memory review on generation change at read %i', async read => {
  const initial = await myLayoutPreference()
  if ('error' in initial) throw new Error(initial.error)
  if (read === 0) state.epoch = 're-enabled'
  else state.changeOnRead = read
  const result = await myLayoutPreference({ token: initial.data.token, layout: 'bold' })
  expect(result).toHaveProperty('error')
  expect(state.writes).toEqual([])
})

it('keeps the original generation through the database guard when consent changes at the last read', async () => {
  state.epoch = 'original'
  state.changeOnRead = 3
  const initial = await myLayoutPreference()
  if ('error' in initial) throw new Error(initial.error)
  const result = await myLayoutPreference({ token: initial.data.token, layout: 'quiet' })
  expect(result).toHaveProperty('error')
  expect(state.writes).toEqual(['original'])
})
