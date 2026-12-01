import { describe, expect, it } from 'vitest'
import { buildWorkload, hoursLabel, workloadLine, WEEK_CAPACITY_MINUTES } from './workload-core'

// TEAM WORKLOAD (Phase 5, owner 2026-12-01): each teammate's open to-dos and planned hours this week,
// with a flag when someone carries more than a week holds.

const TODAY = '2026-12-01'
const team = [
  { id: 'ana', name: 'Ana', avatarUrl: null },
  { id: 'ben', name: 'Ben', avatarUrl: null },
]
const task = (assigneeProfileId: string | null, dueAt: string | null, estMinutes: number | null = null, status: 'open' | 'done' | 'snoozed' = 'open') => ({
  assigneeProfileId,
  dueAt,
  estMinutes,
  status,
})

describe('buildWorkload', () => {
  it('counts open to-dos and this week’s planned hours per person, overdue included', () => {
    const m = buildWorkload({
      team,
      today: TODAY,
      tasks: [
        task('ana', '2026-11-28T17:00:00Z', 60), // overdue, counts
        task('ana', '2026-12-03T17:00:00Z', 90), // this week
        task('ana', '2026-12-20T17:00:00Z', 600), // later: open but no hours this week
        task('ana', '2026-12-02T17:00:00Z', 120, 'done'), // done: ignored
        task('ben', null, 30), // undated: open, no hours
        task(null, '2026-12-02T17:00:00Z', 60), // nobody has it
      ],
    })
    const ana = m.rows.find((r) => r.id === 'ana')!
    expect(ana).toMatchObject({ open: 3, overdue: 1, thisWeek: 1, plannedMinutes: 150, over: false })
    expect(m.rows.find((r) => r.id === 'ben')).toMatchObject({ open: 1, plannedMinutes: 0 })
    expect(m.unassigned).toBe(1)
    expect(m.rows[0].id).toBe('ana')
  })

  it('flags anyone past what a week holds', () => {
    const m = buildWorkload({
      team,
      today: TODAY,
      tasks: [task('ben', '2026-12-04T17:00:00Z', WEEK_CAPACITY_MINUTES + 30)],
    })
    expect(m.overCount).toBe(1)
    expect(m.rows[0]).toMatchObject({ id: 'ben', over: true })
  })

  it('keeps everyone on the team, and adds a guest who holds a to-do here', () => {
    const m = buildWorkload({
      team,
      today: TODAY,
      people: { guest: { id: 'guest', name: 'Cleo', avatarUrl: null } },
      tasks: [task('guest', '2026-12-02T17:00:00Z', 45)],
    })
    expect(m.rows.map((r) => r.id).sort()).toEqual(['ana', 'ben', 'guest'])
    expect(m.rows[0]).toMatchObject({ name: 'Cleo', plannedMinutes: 45 })
  })
})

describe('labels', () => {
  it('words hours and the person line plainly', () => {
    expect(hoursLabel(0)).toBe('0h')
    expect(hoursLabel(45)).toBe('45m')
    expect(hoursLabel(360)).toBe('6h')
    expect(hoursLabel(90)).toBe('1h 30m')
    expect(workloadLine({ open: 3, plannedMinutes: 360, overdue: 1 })).toBe('3 to-dos · 6h this week · 1 overdue')
    expect(workloadLine({ open: 0, plannedMinutes: 0, overdue: 0 })).toBe('Nothing open')
  })
})
