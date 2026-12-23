import { beforeEach, describe, expect, it, vi } from 'vitest'

// MOCKED: the service-role client. This proves how each database answer is read, and that the
// arguments sent are exactly the ones receive_mindmap_task / remove_mindmap_task declare
// (migration 20270403030000).
const db = vi.hoisted(() => ({
  calls: [] as { fn: string; args: Record<string, unknown> }[],
  answer: { data: null as unknown, error: null as { code?: string } | null },
  throws: false,
  row: null as unknown,
  filters: [] as [string, string, string][],
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => {
    if (db.throws) throw new Error('offline')
    return {
      rpc: async (fn: string, args: Record<string, unknown>) => { db.calls.push({ fn, args }); return db.answer },
      from: (table: string) => ({ select: () => ({ eq: (col: string, val: string) => ({ maybeSingle: async () => { db.filters.push([table, col, val]); return { data: db.row, error: db.answer.error } } }) }) }),
    }
  },
}))

import { getMindmapHandoff, getMindmapHandoffForTask, receiveMindmapTaskRow, removeMindmapTaskRow } from './tasks'

const input = { key: 'a'.repeat(64), profileId: 'p1', spaceId: 's1', title: 'Call the venue', sourceRef: 'mindmap-studio:m:n1' }
beforeEach(() => { Object.assign(db, { calls: [], answer: { data: null, error: null }, throws: false, row: null, filters: [] }) })

describe('the hand-off store', () => {
  it('sends the declared arguments and reads created and duplicate', async () => {
    db.answer = { data: { task_id: 't1', created: true }, error: null }
    expect(await receiveMindmapTaskRow(input)).toEqual({ status: 'created', taskId: 't1' })
    expect(db.calls).toEqual([{ fn: 'receive_mindmap_task', args: { p_key: input.key, p_profile: 'p1', p_space: 's1', p_title: 'Call the venue', p_ref: 'mindmap-studio:m:n1' } }])
    db.answer = { data: { task_id: 't1', created: false }, error: null }
    expect(await receiveMindmapTaskRow(input)).toEqual({ status: 'duplicate', taskId: 't1' })
  })
  it('tells "not installed" from "belongs to someone else" from any other failure, and never throws', async () => {
    for (const code of ['PGRST202', '42883', '42P01', 'PGRST205']) {
      db.answer = { data: null, error: { code } }
      expect(await receiveMindmapTaskRow(input)).toEqual({ status: 'absent' })
    }
    db.answer = { data: null, error: { code: '42501' } }
    expect(await receiveMindmapTaskRow(input)).toEqual({ status: 'refused' })
    db.answer = { data: null, error: { code: '22023' } }
    expect(await receiveMindmapTaskRow(input)).toEqual({ status: 'failed' })
    db.answer = { data: { created: true }, error: null }
    expect(await receiveMindmapTaskRow(input)).toEqual({ status: 'failed' })
    db.throws = true
    expect(await receiveMindmapTaskRow(input)).toEqual({ status: 'failed' })
    expect(await removeMindmapTaskRow(input.key, 'p1')).toBe('failed')
    expect(await getMindmapHandoff(input.key)).toBe('failed')
  })
  it('reads a receipt by key or by to-do, and null when there is none', async () => {
    db.row = { handoff_key: input.key, task_id: 't1', space_id: 's1', profile_id: null, source_ref: null, detached_at: '2026-12-21T00:00:00Z' }
    expect(await getMindmapHandoff(input.key)).toEqual({ key: input.key, taskId: 't1', spaceId: 's1', profileId: null, sourceRef: null, detachedAt: '2026-12-21T00:00:00Z' })
    expect(await getMindmapHandoffForTask('t1')).toMatchObject({ taskId: 't1' })
    expect(db.filters).toEqual([['mindmap_task_handoffs', 'handoff_key', input.key], ['mindmap_task_handoffs', 'task_id', 't1']])
    db.row = null
    expect(await getMindmapHandoff(input.key)).toBeNull()
    expect(await getMindmapHandoff('')).toBeNull()
  })
  it('reads each undo answer and treats anything unexpected as a failure', async () => {
    for (const answer of ['removed', 'kept', 'missing'] as const) {
      db.answer = { data: answer, error: null }
      expect(await removeMindmapTaskRow(input.key, 'p1')).toBe(answer)
    }
    expect(db.calls[0]).toEqual({ fn: 'remove_mindmap_task', args: { p_key: input.key, p_profile: 'p1' } })
    db.answer = { data: 'gone', error: null }
    expect(await removeMindmapTaskRow(input.key, 'p1')).toBe('failed')
    db.answer = { data: null, error: { code: '22023' } }
    expect(await removeMindmapTaskRow(input.key, 'p1')).toBe('failed')
  })
})
