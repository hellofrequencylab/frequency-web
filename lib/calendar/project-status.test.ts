import { describe, expect, it } from 'vitest'
import { isProjectOverdue, projectDay, projectStatus, PROJECT_STATUSES, PROJECT_STATUS_LABELS, type ProjectStatus } from './project-status'

describe('project status', () => {
  it('reads active, deferred and done, and everything else (the retired words too) as active', () => {
    expect(projectStatus('deferred')).toBe('deferred')
    expect(projectStatus('blocked')).toBe('active')
    expect(projectStatus('on_track')).toBe('active')
    expect(projectStatus('overdue')).toBe('active')
    expect(projectStatus(null)).toBe('active')
    expect(PROJECT_STATUS_LABELS.deferred).toBe('Deferred')
  })

  it('offers Active, Deferred and Done in order (owner 2026-12-01 23:01Z)', () => {
    const order: readonly ProjectStatus[] = PROJECT_STATUSES
    expect(order).toEqual(['active', 'deferred', 'done'])
    expect(order.map((s) => PROJECT_STATUS_LABELS[s])).toEqual(['Active', 'Deferred', 'Done'])
  })

  it('reads a day key and nothing else', () => {
    expect(projectDay('2027-01-29')).toBe('2027-01-29')
    expect(projectDay('2027-01-29T08:00:00Z')).toBe('2027-01-29')
    expect(projectDay('soon')).toBeNull()
    expect(projectDay(undefined)).toBeNull()
  })

  it('flags an active project past its due day', () => {
    expect(isProjectOverdue({ dueOn: '2026-11-30', status: 'active' }, '2026-12-01')).toBe(true)
    expect(isProjectOverdue({ dueOn: '2026-11-30', status: null }, '2026-12-01')).toBe(true)
  })

  it('never flags a done or deferred project, one due today, or one with no due day', () => {
    expect(isProjectOverdue({ dueOn: '2026-11-30', status: 'done' }, '2026-12-01')).toBe(false)
    expect(isProjectOverdue({ dueOn: '2026-11-30', status: 'deferred' }, '2026-12-01')).toBe(false)
    expect(isProjectOverdue({ dueOn: '2026-12-01', status: 'active' }, '2026-12-01')).toBe(false)
    expect(isProjectOverdue({ dueOn: null, status: 'active' }, '2026-12-01')).toBe(false)
    expect(isProjectOverdue(null, '2026-12-01')).toBe(false)
  })
})
