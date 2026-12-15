import { describe, expect, it } from 'vitest'
import { DEFAULT_WORK_VIEW, groupWorkRows, hiddenColumnsWord, parseHiddenColumns, isCustomWorkView, matchesWorkView, parseWorkView, sortWorkRows, workViewQuery, type WorkRow } from './view'

const row = (over: Partial<WorkRow> & { id: string }): WorkRow => ({ title: over.id, status: 'active', overdue: false, ownerId: null, nextDate: null, todoCount: 0, todoDone: 0, ...over })
const params = (o: Record<string, string>) => (k: string) => o[k] ?? null

describe('the work view in the address', () => {
  it('reads the default from a plain link and writes nothing back for it', () => {
    expect(parseWorkView(params({}))).toEqual(DEFAULT_WORK_VIEW)
    expect(workViewQuery(DEFAULT_WORK_VIEW)).toEqual([])
    expect(isCustomWorkView(DEFAULT_WORK_VIEW)).toBe(false)
  })

  it('round-trips a view and drops what it does not know', () => {
    const view = parseWorkView(params({ group: 'owner', sort: 'date', owner: 'me', status: 'overdue' }))
    expect(view).toEqual({ group: 'owner', sort: 'date', owner: 'me', status: 'overdue' })
    expect(parseWorkView((k) => new URLSearchParams(workViewQuery(view)).get(k))).toEqual(view)
    expect(parseWorkView(params({ group: 'colour', sort: 'x', status: 'late' }))).toEqual(DEFAULT_WORK_VIEW)
  })
})

describe('a layout with its own plain grouping', () => {
  it('a Board means status when the address names no group, and writes type when it is not the plain one', () => {
    expect(parseWorkView(params({}), 'status').group).toBe('status')
    expect(workViewQuery({ ...DEFAULT_WORK_VIEW, group: 'status' }, 'status')).toEqual([])
    expect(workViewQuery(DEFAULT_WORK_VIEW, 'status')).toEqual([['group', 'type']])
    expect(isCustomWorkView({ ...DEFAULT_WORK_VIEW, group: 'status' }, 'status')).toBe(false)
  })
})

describe('the who and status filters', () => {
  const mine = row({ id: 'a', ownerId: 'u1' })
  const theirs = row({ id: 'b', ownerId: 'u2', status: 'done' })
  const late = row({ id: 'c', ownerId: 'u2', overdue: true })

  it('Mine keeps the viewer own rows, and nothing when nobody is signed in', () => {
    const view = { owner: 'me', status: 'any' } as const
    expect([mine, theirs].filter((r) => matchesWorkView(r, view, 'u1'))).toEqual([mine])
    expect(matchesWorkView(mine, view, null)).toBe(false)
  })

  it('a person keeps that person, and a status keeps that status', () => {
    expect([mine, theirs, late].filter((r) => matchesWorkView(r, { owner: 'u2', status: 'any' }, 'u1')).map((r) => r.id)).toEqual(['b', 'c'])
    expect([mine, theirs, late].filter((r) => matchesWorkView(r, { owner: 'anyone', status: 'done' }, null)).map((r) => r.id)).toEqual(['b'])
    expect([mine, theirs, late].filter((r) => matchesWorkView(r, { owner: 'anyone', status: 'overdue' }, null)).map((r) => r.id)).toEqual(['c'])
  })
})

describe('sorting', () => {
  const rows = [row({ id: 'b', title: 'beta', nextDate: '2027-01-09', todoCount: 4, todoDone: 1 }), row({ id: 'n', title: 'No date' }), row({ id: 'a', title: 'Alpha', nextDate: '2027-01-02', todoCount: 9, todoDone: 9 })]

  it('default keeps the order the screen gave', () => {
    expect(sortWorkRows(rows, 'default').map((r) => r.id)).toEqual(['b', 'n', 'a'])
  })

  it('sorts by next date with the undated last, by title without case, and by to-dos left', () => {
    expect(sortWorkRows(rows, 'date').map((r) => r.id)).toEqual(['a', 'b', 'n'])
    expect(sortWorkRows(rows, 'title').map((r) => r.id)).toEqual(['a', 'b', 'n'])
    expect(sortWorkRows(rows, 'todos').map((r) => r.id)).toEqual(['b', 'n', 'a'])
  })
})

describe('grouping', () => {
  const rows = [row({ id: 'a', ownerId: 'u2', status: 'done' }), row({ id: 'b', ownerId: 'u1', overdue: true }), row({ id: 'c' }), row({ id: 'd', ownerId: 'u1', status: 'deferred' })]
  const ownerName = (id: string | null) => ({ u1: 'Daniel', u2: 'Emily' })[id ?? ''] ?? ''

  it('by status leads with Overdue and leaves empty groups out', () => {
    expect(groupWorkRows(rows, 'status', { ownerName }).map((g) => [g.label, g.rows.map((r) => r.id)])).toEqual([
      ['Overdue', ['b']],
      ['Active', ['c']],
      ['Deferred', ['d']],
      ['Done', ['a']],
    ])
  })

  it('by owner reads names in order with the ownerless last', () => {
    expect(groupWorkRows(rows, 'owner', { ownerName }).map((g) => [g.label, g.rows.map((r) => r.id)])).toEqual([
      ['Daniel', ['b', 'd']],
      ['Emily', ['a']],
      ['No owner yet', ['c']],
    ])
  })

  it('by type follows the screen own types and order, and no groups is one table', () => {
    const typeOf = (r: WorkRow) => (r.id === 'a' ? { key: 'events', label: 'Events' } : { key: 'todo', label: 'To Do' })
    expect(groupWorkRows(rows, 'type', { ownerName, typeOf, typeOrder: ['todo', 'events'] }).map((g) => g.label)).toEqual(['To Do', 'Events'])
    expect(groupWorkRows(rows, 'none', { ownerName, allLabel: 'Projects' })).toHaveLength(1)
    expect(groupWorkRows([], 'none', { ownerName })).toEqual([])
  })

  it('by due week leads with Overdue, and by label puts a project under each of its labels', () => {
    const dated = [row({ id: 'a', nextDate: '2026-12-16' }), row({ id: 'b', nextDate: '2026-12-01', overdue: true }), row({ id: 'c', nextDate: '2026-12-22', labels: ['Venue', 'Press'] }), row({ id: 'd', labels: ['Press'] })]
    expect(groupWorkRows(dated, 'week', { ownerName, today: '2026-12-15' }).map((g) => [g.label, g.rows.map((r) => r.id)])).toEqual([
      ['Overdue', ['b']],
      ['This week', ['a']],
      ['Next week', ['c']],
      ['No date', ['d']],
    ])
    expect(groupWorkRows(dated, 'label', { ownerName }).map((g) => [g.label, g.rows.map((r) => r.id)])).toEqual([
      ['Press', ['c', 'd']],
      ['Venue', ['c']],
      ['No label', ['a', 'b']],
    ])
  })

  it('sorts by last changed, newest first', () => {
    const changed = [row({ id: 'a', updatedAt: '2026-12-01T00:00:00Z' }), row({ id: 'b', updatedAt: '2026-12-14T00:00:00Z' }), row({ id: 'c' })]
    expect(sortWorkRows(changed, 'changed', ownerName).map((r) => r.id)).toEqual(['b', 'a', 'c'])
  })
})

describe('the columns a view hides', () => {
  const COLS = ['next', 'owner', 'type', 'labels'] as const
  const BASE = ['type', 'labels'] as const

  it('takes the screen own set from a plain link and writes nothing back for it', () => {
    expect(parseHiddenColumns(null, COLS, BASE)).toEqual(['type', 'labels'])
    expect(hiddenColumnsWord(['labels', 'type'], COLS, BASE)).toBeNull()
  })

  it('round trips a choice, drops a word that is not a column, and says "none" for everything shown', () => {
    expect(hiddenColumnsWord(['owner'], COLS, BASE)).toBe('owner')
    expect(parseHiddenColumns('owner-bogus-labels', COLS, BASE)).toEqual(['owner', 'labels'])
    expect(hiddenColumnsWord([], COLS, BASE)).toBe('none')
    expect(parseHiddenColumns('none', COLS, BASE)).toEqual([])
  })
})
