import { beforeEach, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const m = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], failFrom: Infinity }))
// A small crm_tasks that applies the filters, the order, the page and PostgREST's 1,000 row cap.
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => ({ select: () => {
  let rows = m.rows
  const read = (from: number, to: number) => from >= m.failFrom ? { data: null, error: { message: 'down' } }
    : { data: [...rows].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || String(b.id).localeCompare(String(a.id))).slice(from, Math.min(to + 1, from + 1000)), error: null }
  const q = {
    eq: (k: string, v: unknown) => { rows = rows.filter((r: Row) => r[k] === v); return q },
    in: (k: string, vs: unknown[]) => { rows = rows.filter((r: Row) => vs.includes(r[k])); return q },
    order: () => q,
    range: async (from: number, to: number) => read(from, to),
    limit: async (n: number) => read(0, n - 1),
  }
  return q
} }) }) }))
import { listTasks, listTasksInPlans } from './tasks'

const day = (n: number) => new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString()
const rows = (count: number, status: string, from: number) => Array.from({ length: count }, (_, n) => ({ id: `${status}-${String(n).padStart(4, '0')}`, space_id: 's', plan_id: 'p', status, title: 't', created_at: day(from + Math.floor(n / 3)) }))
beforeEach(() => { m.failFrom = Infinity; m.rows = [] })

it('keeps every unfinished to-do however much newer work is finished', async () => {
  m.rows = [...rows(620, 'open', 0), ...rows(5, 'doing', 0), ...rows(5, 'snoozed', 0), ...rows(600, 'done', 5000), { ...rows(1, 'open', 0)[0], id: 'other', space_id: 'x', plan_id: 'y' }]
  for (const list of [await listTasks({ spaceId: 's', limit: 500 }), await listTasksInPlans(['p'], 200)]) {
    expect(list).toHaveLength(630)
    expect(new Set(list.map(t => t.id)).size).toBe(630)
    expect(list.some(t => t.status === 'done' || t.id === 'other')).toBe(false)
  }
})
it('fills what is left with the newest finished ones, newest first', async () => {
  m.rows = [...rows(3, 'open', 0), ...rows(300, 'done', 5000)]
  const list = await listTasks({ spaceId: 's', limit: 10 })
  expect(list.map(t => t.status)).toEqual([...Array(7).fill('done'), ...Array(3).fill('open')])
  expect(list[0].id).toBe('done-0299')
})
it('answers a failed page with nothing, never a list that looks whole', async () => {
  m.rows = rows(620, 'open', 0); m.failFrom = 500
  expect(await listTasks({ spaceId: 's' })).toEqual([])
})
it('still reads one status on its own, inside the limit', async () => {
  m.rows = [...rows(30, 'open', 0), ...rows(5, 'done', 0)]
  expect(await listTasks({ spaceId: 's', status: 'open', limit: 20 })).toHaveLength(20)
})
