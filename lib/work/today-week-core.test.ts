import { describe, expect, it } from 'vitest'
import type { NeedsYouModel, NeedsYouTodo } from './needs-you-core'
import { canPlanTodo, hourLabel, placeOnWeek, planLine, slotMinute, weekDays } from './today-week-core'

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

  it('lays each to-do once: all day under its day, a planned one in its hour, and a just-dropped one where it landed', () => {
    const rows = [
      todo({ id: 'call', due: '2026-12-01', startMin: 600, estMinutes: 60 }),
      todo({ id: 'email', due: '2026-12-01' }),
      todo({ id: 'early', due: '2026-12-03', startMin: 360 }),
      todo({ id: 'nodate' }),
      todo({ id: 'later', due: '2026-12-20' }),
      todo({ id: 'ticked', due: '2026-12-02' }),
    ]
    const cols = placeOnWeek(model(rows), weekDays('2026-12-01'), { nodate: { due: '2026-12-02', startMin: 870 } }, new Set(['ticked']))
    const first = cols[0]!
    expect(first.allDay.map((r) => r.id)).toEqual(['email'])
    expect(first.timed).toEqual([expect.objectContaining({ startMin: 600, hour: 10, lengthMin: 60 })])
    expect(cols[1]!.timed.map((t) => [t.row.id, t.hour, t.lengthMin])).toEqual([['nodate', 14, 30]])
    expect(cols[1]!.allDay).toEqual([])
    // Planned before 7 AM: it still shows, in the first row.
    expect(cols[2]!.timed[0]).toMatchObject({ startMin: 360, hour: 7 })
    expect(cols.flatMap((c) => [...c.allDay, ...c.timed.map((t) => t.row)]).map((r) => r.id).sort()).toEqual(['call', 'early', 'email', 'nodate'])
  })

  it('reads a drop on the top half of an hour as on the hour, the bottom half as half past', () => {
    expect(slotMinute(10, 0.2)).toBe(600)
    expect(slotMinute(10, 0.7)).toBe(630)
    expect(hourLabel(13)).toBe('1 PM')
  })

  it('lets an editor plan their own Space’s to-dos, not a shared Plan’s, and says where it went', () => {
    expect(canPlanTodo({ sharedFrom: null }, true)).toBe(true)
    expect(canPlanTodo({ sharedFrom: 'Other Space' }, true)).toBe(false)
    expect(canPlanTodo({ sharedFrom: null }, false)).toBe(false)
    expect(planLine('2026-12-03', 600)).toMatch(/^Planned for .+Dec 3 at 10 AM\.$/)
    expect(planLine('2026-12-03', null)).toMatch(/^Planned for .+Dec 3\.$/)
  })
})
