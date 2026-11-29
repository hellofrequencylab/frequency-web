import type { CalendarEvent } from './item'

// TASK DUE DATES as a calendar layer (ADR-1386 P4, ADR-1385 §7). One adapter: crm_tasks rows
// to CalendarEvent. Team only. The grid does not special-case them.

export interface PlanDueTask {
  id: string
  title: string
  dueAt: string
  planId: string | null
  /** A pipeline follow-up (SCAN-1380): its deal's title and where the deal opens. */
  dealTitle?: string | null
  dealHref?: string | null
}

export function dueTaskToCalendarItem(task: PlanDueTask): CalendarEvent | null {
  const due = Date.parse(task.dueAt)
  if (Number.isNaN(due)) return null
  const dayKey = task.dueAt.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) return null
  return {
    slug: `todo-${task.id}`,
    title: task.title,
    dayKey,
    timeLabel: task.dealHref ? 'Follow-up' : 'To-do',
    whenLabel: dayKey,
    startInstantIso: new Date(due).toISOString(),
    location: null,
    goingCount: 0,
    coverUrl: null,
    isCancelled: false,
    layer: 'todos',
    notes: task.planId ? 'Plan to-do' : task.dealHref ? `Follow-up for ${task.dealTitle?.trim() || 'a deal'}` : null,
    dealHref: task.dealHref ?? null,
  }
}

/** Due to-dos whose day sits in [fromDay, toDay). Team calendar only. */
export function dueTasksInWindow(
  tasks: readonly PlanDueTask[],
  fromDay: string,
  toDay: string,
): CalendarEvent[] {
  return tasks
    .map(dueTaskToCalendarItem)
    .filter((item): item is CalendarEvent => !!item && item.dayKey >= fromDay && item.dayKey < toDay)
}

/** A deal's expected close date (SCAN-1384): the day the pipeline says it should land. */
interface DealCloseDate {
  id: string
  title: string
  /** crm_deals.expected_close_date, a plain day (YYYY-MM-DD). */
  expectedCloseDate: string
  href: string | null
}

/** One "Close" chip on the To-dos layer, on the deal's expected close day. Team only. */
function dealCloseToCalendarItem(deal: DealCloseDate): CalendarEvent | null {
  const dayKey = deal.expectedCloseDate.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey) || Number.isNaN(Date.parse(`${dayKey}T00:00:00Z`))) return null
  const title = deal.title.trim() || 'Untitled deal'
  return {
    slug: `close-${deal.id}`,
    title,
    dayKey,
    timeLabel: 'Close',
    whenLabel: dayKey,
    startInstantIso: null,
    location: null,
    goingCount: 0,
    coverUrl: null,
    isCancelled: false,
    layer: 'todos',
    notes: `Expected close for ${title}`,
    dealHref: deal.href,
  }
}

/** Close dates whose day sits in [fromDay, toDay). Team calendar only. */
export function dealClosesInWindow(deals: readonly DealCloseDate[], fromDay: string, toDay: string): CalendarEvent[] {
  return deals
    .map(dealCloseToCalendarItem)
    .filter((item): item is CalendarEvent => !!item && item.dayKey >= fromDay && item.dayKey < toDay)
}
