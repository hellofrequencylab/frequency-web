import { describe, expect, it } from 'vitest'
import type { NeedsYouModel, NeedsYouTodo } from './needs-you-core'
import { canPlanTodo, moveChoices, placeOnWeek, planLine, weekDays } from './today-week-core'

const space = { id: 's1', slug: 'royal-temple', name: 'Royal Temple' }

function todo(over: Partial<NeedsYouTodo> & { id: string }): NeedsYouTodo {
  return {
    kind: 'todo',
    title: over.id,
    due: null,
    dueLabel: null,
    overdue: false,
    assignee: null,
    mine: true,
    parent: null,
    href: '/x',
    claimable: false,
    sharedFrom: null,
    startMin: null,
    estMinutes: null,
    space,
    ...over,
  }
}

function model(rows: NeedsYouTodo[]): NeedsYouModel {
  return {
    sections: [
      { key: 'now', title: 'Do now', rows: rows.slice(0, 2) },
      { key: 'later', title: 'Later', rows: rows.slice(1) },
    ],
    counts: { overdue: 0, today: 0, tagged: 0, waiting: 0, unscheduled: 0, decide: 0, soon: 0, total: 0 },
    unclaimed: 0,
    summary: '',
    today: '2026-12-01',
  }
}

describe('the Week beside Today', () => {
  it('runs from today for seven days, named the way the calendar names them', () => {
    const days = weekDays('2026-12-01')
    expect(days).toHaveLength(7)
    expect(days[0]).toMatchObject({ key: '2026-12-01', isToday: true })
    expect(days[6]?.key).toBe('2026-12-07')
    expect(days.every((d) => d.weekday.length === 3 && /^[A-Z][a-z]{2} \d+$/.test(d.date))).toBe(true)
    expect(weekDays('')).toEqual([])
  })

  it('lays each to-do once under its day, timed or not, and a just-moved one where it landed', () => {
    const rows = [
      todo({ id: 'call', due: '2026-12-01', startMin: 600, estMinutes: 60 }),
      todo({ id: 'email', due: '2026-12-01' }),
      todo({ id: 'early', due: '2026-12-03', startMin: 360 }),
      todo({ id: 'nodate' }),
      todo({ id: 'later', due: '2026-12-20' }),
      todo({ id: 'ticked', due: '2026-12-02' }),
    ]
    const cols = placeOnWeek(model(rows), weekDays('2026-12-01'), { nodate: { due: '2026-12-02', startMin: null } }, new Set(['ticked']))
    expect(cols.map((c) => c.rows.map((r) => r.id))).toEqual([['call', 'email'], ['nodate'], ['early'], [], [], [], []])
  })

  it('offers Today, Tomorrow and Next week as quick days', () => {
    expect(moveChoices('2026-12-01')).toEqual([
      { label: 'Today', day: '2026-12-01' },
      { label: 'Tomorrow', day: '2026-12-02' },
      { label: 'Next week', day: '2026-12-08' },
    ])
    expect(moveChoices('')).toEqual([])
  })

  it('lets an editor plan their own Space’s to-dos, not a shared Plan’s, and says where it went', () => {
    expect(canPlanTodo({ sharedFrom: null }, true)).toBe(true)
    expect(canPlanTodo({ sharedFrom: 'Other Space' }, true)).toBe(false)
    expect(canPlanTodo({ sharedFrom: null }, false)).toBe(false)
    expect(planLine('2026-12-03')).toMatch(/^Moved to .+Dec 3\.$/)
    expect(planLine(null)).toBe('Took the day off it.')
  })
})
