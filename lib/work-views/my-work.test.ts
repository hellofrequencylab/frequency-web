import { describe, expect, it } from 'vitest'
import { groupMyWork, parseMyWorkGrouping, type MyWorkItem } from './my-work'

const item = (over: Partial<MyWorkItem> & { id: string }): MyWorkItem => ({ title: over.id, status: 'open', dueDay: null, assigneeId: 'me', planId: null, planTitle: null, priority: null, spaceId: 's1', spaceSlug: 'one', spaceName: 'One', ...over })
const ITEMS = [
  item({ id: 'late', dueDay: '2026-12-01' }),
  item({ id: 'soon', dueDay: '2026-12-16', spaceId: 's2', spaceSlug: 'two', spaceName: 'Another' }),
  item({ id: 'undated', spaceId: 's2', spaceSlug: 'two', spaceName: 'Another' }),
  item({ id: 'far', dueDay: '2027-02-01' }),
]

describe('my work across Spaces', () => {
  it('groups by Space, the one you are in first, each soonest first', () => {
    expect(groupMyWork(ITEMS, 'space', '2026-12-15', 's1').map((g) => [g.label, g.spaceSlug, g.rows.map((r) => r.id)])).toEqual([
      ['One', 'one', ['late', 'far']],
      ['Another', 'two', ['soon', 'undated']],
    ])
    expect(groupMyWork(ITEMS, 'space', '2026-12-15').map((g) => g.label)).toEqual(['Another', 'One'])
  })

  it('groups by due week in order, across Spaces', () => {
    expect(groupMyWork(ITEMS, 'week', '2026-12-15').map((g) => [g.label, g.rows.map((r) => r.id)])).toEqual([
      ['Overdue', ['late']],
      ['This week', ['soon']],
      ['Later', ['far']],
      ['No date', ['undated']],
    ])
  })

  it('reads the grouping from the address', () => {
    expect([parseMyWorkGrouping('week'), parseMyWorkGrouping('owner'), parseMyWorkGrouping(null)]).toEqual(['week', 'space', 'space'])
  })
})
