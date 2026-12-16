import { describe, expect, it } from 'vitest'
import { teamLoadColumns } from './team-load'
import type { TodoRow } from './todo-view'

const todo = (over: Partial<TodoRow> & { id: string; estMinutes?: number | null }) => ({ title: over.id, status: 'open' as const, dueDay: null, assigneeId: null, planId: null, planTitle: null, priority: null, ...over })
const team = [
  { id: 'a', name: 'Ana', avatarUrl: null },
  { id: 'b', name: 'Ben', avatarUrl: null },
]

describe('team load', () => {
  it('gives each person the to-dos that are late or due in seven days, with hours, heaviest first', () => {
    const cols = teamLoadColumns(
      [
        todo({ id: 'late', assigneeId: 'b', dueDay: '2026-12-10', estMinutes: 60 }),
        todo({ id: 'soon', assigneeId: 'b', dueDay: '2026-12-21', estMinutes: 90, status: 'doing' }),
        todo({ id: 'far', assigneeId: 'b', dueDay: '2026-12-22' }),
        todo({ id: 'undated', assigneeId: 'a' }),
        todo({ id: 'done', assigneeId: 'a', dueDay: '2026-12-16', status: 'done' }),
        todo({ id: 'free', dueDay: '2026-12-16' }),
      ],
      team,
      '2026-12-15',
    )
    expect(cols.map((c) => [c.name, c.rows.map((r) => r.id), c.later, c.line, c.over])).toEqual([
      ['Ben', ['late', 'soon'], 1, '2 due in 7 days · 2h 30m', false],
      ['Ana', [], 1, '0 due in 7 days', false],
      ['Nobody yet', ['free'], 0, '1 due in 7 days', false],
    ])
    expect(cols[0].overdue).toBe(1)
  })

  it('flags a week past forty hours', () => {
    const cols = teamLoadColumns([todo({ id: 'big', assigneeId: 'a', dueDay: '2026-12-16', estMinutes: 41 * 60 })], team, '2026-12-15')
    expect(cols[0]).toMatchObject({ name: 'Ana', over: true, line: '1 due in 7 days · 41h' })
  })
})
