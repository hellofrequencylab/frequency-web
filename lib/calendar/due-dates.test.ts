import { describe, it, expect } from 'vitest'
import { dueTaskToCalendarItem } from './due-dates'

describe('dueTaskToCalendarItem', () => {
  it('maps a to-do onto the team calendar', () => {
    const item = dueTaskToCalendarItem({
      id: 't1',
      title: 'Confirm room',
      dueAt: '2026-10-01T12:00:00.000Z',
      planId: 'p1',
    })
    expect(item?.dayKey).toBe('2026-10-01')
    expect(item?.layer).toBe('todos')
    expect(item?.slug).toBe('todo-t1')
  })

  it('labels a pipeline follow-up with its deal and where the deal opens (SCAN-1380)', () => {
    const item = dueTaskToCalendarItem({
      id: 't2',
      title: 'Call Sam back',
      dueAt: '2026-12-02T17:00:00.000Z',
      planId: null,
      dealTitle: 'Sam, Business Space',
      dealHref: '/admin/crm/pipeline/d1',
    })
    expect(item?.timeLabel).toBe('Follow-up')
    expect(item?.notes).toBe('Follow-up for Sam, Business Space')
    expect(item?.dealHref).toBe('/admin/crm/pipeline/d1')
  })

  it('leaves a plain to-do without a deal link', () => {
    const item = dueTaskToCalendarItem({ id: 't3', title: 'Buy tape', dueAt: '2026-12-02T17:00:00.000Z', planId: null })
    expect(item?.timeLabel).toBe('To-do')
    expect(item?.dealHref).toBeNull()
  })
})
