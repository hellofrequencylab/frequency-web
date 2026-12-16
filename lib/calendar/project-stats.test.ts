import { describe, expect, it } from 'vitest'
import { dueDistance, projectTodoStats } from './project-stats'

const t = (status: string, dueAt: string | null, assigneeProfileId: string | null = 'a') => ({ status, dueAt, assigneeProfileId }) as never

describe('a project in numbers', () => {
  it('counts done, open, overdue, this week and undated from the same to-dos', () => {
    const stats = projectTodoStats(
      [
        t('done', '2026-12-01T12:00:00.000Z'),
        t('open', '2026-12-10T12:00:00.000Z'), // overdue
        t('doing', '2026-12-15T12:00:00.000Z'), // today counts as this week
        t('open', '2026-12-21T12:00:00.000Z', 'b'), // last day of the week
        t('open', '2026-12-22T12:00:00.000Z', 'b'), // later
        t('open', null, 'b'),
        t('open', null, null),
      ],
      '2026-12-15',
    )
    expect(stats).toMatchObject({ total: 7, done: 1, open: 6, overdue: 1, thisWeek: 2, undated: 2 })
    expect(stats.holders).toEqual([
      { id: 'b', open: 3 },
      { id: 'a', open: 2 },
    ])
  })

  it('says how far off the due day is in plain words', () => {
    expect(dueDistance('2026-12-15', '2026-12-15')).toBe('Due today')
    expect(dueDistance('2026-12-16', '2026-12-15')).toBe('Due tomorrow')
    expect(dueDistance('2027-01-31', '2026-12-15')).toBe('In 47 days')
    expect(dueDistance('2026-12-14', '2026-12-15')).toBe('1 day late')
    expect(dueDistance('2026-12-10', '2026-12-15')).toBe('5 days late')
    expect(dueDistance(null, '2026-12-15')).toBeNull()
  })
})
