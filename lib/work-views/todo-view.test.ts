import { describe, expect, it } from 'vitest'
import { estimateLabel, groupTodoRows, matchesTodoView, parseTodoOwner, sortTodoRows, todoDueWeek, todoViewQuery, type TodoRow } from './todo-view'

// Tuesday.
const TODAY = '2026-12-15'
const row = (over: Partial<TodoRow>): TodoRow => ({ id: 'a', title: 'Call venue', status: 'open', dueDay: null, assigneeId: 'me', planId: null, planTitle: null, priority: null, ...over })

describe('the To-dos view', () => {
  it('opens on the viewer, and says "anyone" out loud', () => {
    expect(parseTodoOwner(null)).toBe('me')
    expect(parseTodoOwner('anyone')).toBe('anyone')
    expect(todoViewQuery({ group: 'week', sort: 'default', owner: 'me', status: 'any' })).toEqual([])
    expect(todoViewQuery({ group: 'project', sort: 'default', owner: 'anyone', status: 'doing' }, true)).toEqual([
      ['group', 'project'],
      ['owner', 'anyone'],
      ['status', 'doing'],
      ['kind', 'loose'],
    ])
  })

  it('reads a due week from the day, Monday to Sunday', () => {
    expect(todoDueWeek(row({ dueDay: '2026-12-14' }), TODAY)).toBe('overdue')
    expect(todoDueWeek(row({ dueDay: '2026-12-15' }), TODAY)).toBe('this')
    expect(todoDueWeek(row({ dueDay: '2026-12-20' }), TODAY)).toBe('this')
    expect(todoDueWeek(row({ dueDay: '2026-12-21' }), TODAY)).toBe('next')
    expect(todoDueWeek(row({ dueDay: '2026-12-28' }), TODAY)).toBe('later')
    expect(todoDueWeek(row({}), TODAY)).toBe('none')
    // A done to-do whose day has passed is not late.
    expect(todoDueWeek(row({ dueDay: '2026-12-14', status: 'done' }), TODAY)).toBe('this')
  })

  it('counts Doing as open, and shows Done only when asked', () => {
    const any = { owner: 'anyone', status: 'any' } as const
    expect(matchesTodoView(row({ status: 'doing' }), any, 'me', TODAY)).toBe(true)
    expect(matchesTodoView(row({ status: 'done' }), any, 'me', TODAY)).toBe(false)
    expect(matchesTodoView(row({ status: 'done' }), { owner: 'anyone', status: 'done' }, 'me', TODAY)).toBe(true)
    expect(matchesTodoView(row({ status: 'doing' }), { owner: 'anyone', status: 'todo' }, 'me', TODAY)).toBe(false)
    expect(matchesTodoView(row({ assigneeId: 'emily' }), { owner: 'me', status: 'any' }, 'me', TODAY)).toBe(false)
    expect(matchesTodoView(row({ planId: 'p1' }), any, 'me', TODAY, true)).toBe(false)
  })

  it('groups by due week in reading order, soonest first inside', () => {
    const rows = sortTodoRows(
      [row({ id: '1', dueDay: '2026-12-30' }), row({ id: '2' }), row({ id: '3', dueDay: '2026-12-16' }), row({ id: '4', dueDay: '2026-12-01' })],
      'default',
      () => '',
    )
    const groups = groupTodoRows(rows, 'week', { today: TODAY, ownerName: () => '' })
    expect(groups.map((g) => g.label)).toEqual(['Overdue', 'This week', 'Later', 'No date'])
    expect(groups.map((g) => g.rows.map((r) => r.id).join())).toEqual(['4', '3', '1', '2'])
  })

  it('groups by project with loose to-dos last', () => {
    const groups = groupTodoRows([row({ id: '1' }), row({ id: '2', planId: 'p', planTitle: 'Winter Market' })], 'project', { today: TODAY, ownerName: () => '' })
    expect(groups.map((g) => g.label)).toEqual(['Winter Market', 'No project'])
  })

  it('groups by priority, highest first, and by label', () => {
    const rows = [row({ id: 'a', priority: 'low' }), row({ id: 'b', priority: 'urgent' }), row({ id: 'c', labels: ['Press'] })]
    const ctx = { today: TODAY, ownerName: () => '' }
    expect(groupTodoRows(rows, 'priority', ctx).map((g) => g.rows.map((r) => r.id))).toEqual([['b'], ['a'], ['c']])
    expect(groupTodoRows(rows, 'label', ctx).map((g) => [g.label, g.rows.map((r) => r.id)])).toEqual([
      ['Press', ['c']],
      ['No label', ['a', 'b']],
    ])
  })

  it('carries the hidden columns in the address and words an estimate plainly', () => {
    expect(todoViewQuery({ group: 'week', sort: 'default', owner: 'me', status: 'any' }, false, 'owner')).toEqual([['hide', 'owner']])
    expect(estimateLabel(90)).toBe('1h 30m')
    expect(estimateLabel(45)).toBe('45m')
    expect(estimateLabel(null)).toBeNull()
  })
})
