import { expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
const rows = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => ({
  select() { return this }, eq() { return this }, order() { return this }, limit: rows,
}) }) }))
import { personThreads } from './relay-history'

it('names only this person’s threads in this Space, and nothing when the read fails', async () => {
  rows.mockResolvedValue({ data: [
    { id: 'a', ref: 1, space_id: 'studio', contact_id: 'alex' },
    { id: 'b', ref: 2, space_id: 'other', contact_id: 'alex' },
    { id: 'c', ref: 3, space_id: 'studio', contact_id: 'sam' },
  ] })
  expect(await personThreads('studio', 'alex')).toEqual([{ id: 'a', ref: 1 }])
  expect(await personThreads('studio', '')).toEqual([])
  rows.mockResolvedValue({ data: null, error: {} })
  expect(await personThreads('studio', 'alex')).toEqual([])
})
