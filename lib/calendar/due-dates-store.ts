import 'server-only'
import { getDealTitles, listOpenDealCloseDates } from '@/lib/crm/pipeline'
import { getSpaceById } from '@/lib/spaces/store'
import { dealDrawerHref } from '@/lib/crm/deal-href'
import { listTasksWithShared } from './shared-tasks'
import { dealClosesInWindow, dueTasksInWindow, type PlanDueTask } from './due-dates'
import type { CalendarEvent } from './item'

// TASK DUE DATES IO (ADR-1386 P4). Service-role crm_tasks behind a staff-gated caller, plus the
// to-dos of Plans shared with this Space (LIVE-544), the same list the inbox reads.
// The mapping stays in due-dates.ts.
//
// A PIPELINE FOLLOW-UP (SCAN-1380) is a to-do with a deal_id. It carries its deal's title and where
// the deal opens, so the chip says which lead it is. The deal read is bound to this Space's own
// deals (space_id AND id), so a shared Plan's row can never pull another Space's deal title.

export async function listDueDateItems(
  spaceId: string,
  fromDay: string,
  toDay: string,
): Promise<CalendarEvent[]> {
  const tasks = (await listTasksWithShared(spaceId)).filter((t) => t.status !== 'done' && t.dueAt)
  const dealIds = [...new Set(tasks.map((t) => (t.spaceId === spaceId ? t.dealId : null)).filter(Boolean) as string[])]
  const deals = dealIds.length > 0 ? await readDealLinks(spaceId, dealIds) : new Map<string, { title: string; href: string }>()
  const due: PlanDueTask[] = tasks.map((t) => {
    const deal = t.dealId && t.spaceId === spaceId ? deals.get(t.dealId) : undefined
    return {
      id: t.id,
      title: t.title,
      dueAt: t.dueAt as string,
      planId: t.planId,
      dealTitle: deal?.title ?? null,
      dealHref: deal?.href ?? null,
    }
  })
  return [...dueTasksInWindow(due, fromDay, toDay), ...(await listDealCloseItems(spaceId, fromDay, toDay))]
}

/** EXPECTED CLOSE DATES (SCAN-1384): each open deal of THIS Space paints a "Close" chip on the day
 *  its expected_close_date names, beside the to-dos. FAIL-SAFE: no chips on any error. */
async function listDealCloseItems(spaceId: string, fromDay: string, toDay: string): Promise<CalendarEvent[]> {
  try {
    const closes = await listOpenDealCloseDates(spaceId, fromDay, toDay)
    if (closes.length === 0) return []
    // A close date opens the deal's side drawer on the Projects page (SCAN-1412), the same drawer the
    // Projects page opens, with the full deal one link inside it.
    const space = await getSpaceById(spaceId)
    return dealClosesInWindow(
      closes.map((d) => ({ id: d.id, title: d.title, expectedCloseDate: d.expectedCloseDate, href: space ? dealDrawerHref(d.id, space.slug) : null })),
      fromDay,
      toDay,
    )
  } catch {
    return []
  }
}

/** This Space's deals by id: title + where each opens. FAIL-SAFE: an empty map on any error. */
async function readDealLinks(spaceId: string, ids: string[]): Promise<Map<string, { title: string; href: string }>> {
  const out = new Map<string, { title: string; href: string }>()
  try {
    const [space, titles] = await Promise.all([getSpaceById(spaceId), getDealTitles(ids, spaceId)])
    if (!space) return out
    for (const [id, title] of titles) out.set(id, { title, href: dealDrawerHref(id, space.slug) })
  } catch {
    // The chip still paints as a follow-up; it just cannot name or open its deal.
  }
  return out
}
