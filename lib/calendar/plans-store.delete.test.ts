import { beforeEach, describe, expect, it, vi } from 'vitest'

// SCAN-1475. Delete forever removes the Plan first under the caller's session, so a refusal changes nothing,
// then clears the pencils it counted beforehand (a teammate's private ones included) under service role.

vi.mock('server-only', () => ({}))
vi.mock('@/lib/log', () => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

type Result = { data?: unknown; error: { message: string; code?: string } | null }
const calls: string[] = []
let planResult: Result
let pencilRead: Result
let pencilDelete: Result

/** A chain that records its table and verb, and resolves to the given result whatever filters follow. */
function chain(label: string, result: () => Result) {
  const c: Record<string, unknown> = {}
  for (const m of ['eq', 'is', 'in', 'select']) c[m] = () => c
  c.then = (res: (v: Result) => unknown) => { calls.push(label); return Promise.resolve(result()).then(res) }
  return c
}

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: (t: string) => ({ delete: () => chain(`session:${t}:delete`, () => planResult) }),
  }),
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (t: string) => ({
      select: () => chain(`admin:${t}:select`, () => pencilRead),
      delete: () => chain(`admin:${t}:delete`, () => pencilDelete),
    }),
  }),
}))

import { deleteSpacePlanRows } from './plans-store'

beforeEach(() => {
  calls.length = 0
  planResult = { data: [{ id: 'p1' }], error: null }
  pencilRead = { data: [{ id: 'e1' }, { id: 'e2' }], error: null }
  pencilDelete = { data: null, error: null }
})

describe('deleteSpacePlanRows (SCAN-1475)', () => {
  it('counts the pencils, deletes the Plan, then clears the pencils', async () => {
    await expect(deleteSpacePlanRows('s1', 'p1')).resolves.toEqual({ data: true })
    expect(calls).toEqual(['admin:space_calendar_entries:select', 'session:space_plans:delete', 'admin:space_calendar_entries:delete'])
  })

  it('touches no date when the session may not delete the Plan', async () => {
    planResult = { data: [], error: null }
    const res = await deleteSpacePlanRows('s1', 'p1')
    expect(res).toHaveProperty('error')
    expect(calls).not.toContain('admin:space_calendar_entries:delete')
  })

  it('skips the pencil delete when the Plan has none', async () => {
    pencilRead = { data: [], error: null }
    await expect(deleteSpacePlanRows('s1', 'p1')).resolves.toEqual({ data: true })
    expect(calls).toEqual(['admin:space_calendar_entries:select', 'session:space_plans:delete'])
  })

  it('still reports the project deleted when a pencil cannot be cleared', async () => {
    pencilDelete = { data: null, error: { message: 'boom', code: '500' } }
    await expect(deleteSpacePlanRows('s1', 'p1')).resolves.toEqual({ data: true })
  })
})
