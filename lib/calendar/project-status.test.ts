import { describe, expect, it } from 'vitest'
import { isProjectOverdue, projectDay, projectStatus, PROJECT_STATUSES, PROJECT_STATUS_LABELS, type ProjectStatus } from './project-status'

describe('project status', () => {
  it('reads the four owner-picked values and defaults the rest to on track', () => {
    expect(projectStatus('blocked')).toBe('blocked')
    expect(projectStatus('overdue')).toBe('on_track')
    expect(projectStatus(null)).toBe('on_track')
    expect(PROJECT_STATUS_LABELS.at_risk).toBe('At risk')
  })

  it('offers the four owner-picked values in order, each with a word', () => {
    const order: readonly ProjectStatus[] = PROJECT_STATUSES
    expect(order).toEqual(['on_track', 'at_risk', 'blocked', 'done'])
    expect(order.map((s) => PROJECT_STATUS_LABELS[s])).toEqual(['On track', 'At risk', 'Blocked', 'Done'])
  })

  it('reads a day key and nothing else', () => {
    expect(projectDay('2027-01-29')).toBe('2027-01-29')
    expect(projectDay('2027-01-29T08:00:00Z')).toBe('2027-01-29')
    expect(projectDay('soon')).toBeNull()
    expect(projectDay(undefined)).toBeNull()
  })

  it('flags a project past its due day that is not done', () => {
    expect(isProjectOverdue({ dueOn: '2026-11-30', status: 'on_track' }, '2026-12-01')).toBe(true)
    expect(isProjectOverdue({ dueOn: '2026-11-30', status: null }, '2026-12-01')).toBe(true)
  })

  it('never flags a done project, one due today, or one with no due day', () => {
    expect(isProjectOverdue({ dueOn: '2026-11-30', status: 'done' }, '2026-12-01')).toBe(false)
    expect(isProjectOverdue({ dueOn: '2026-12-01', status: 'blocked' }, '2026-12-01')).toBe(false)
    expect(isProjectOverdue({ dueOn: null, status: 'at_risk' }, '2026-12-01')).toBe(false)
    expect(isProjectOverdue(null, '2026-12-01')).toBe(false)
  })
})
