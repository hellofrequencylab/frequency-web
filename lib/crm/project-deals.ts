// DEALS ON THE PROJECTS PAGE (SCAN-1410, ADR-2001). The pure half: a Space's deals folded into the
// card the Projects page draws and the columns of its Deals board. No React, no Supabase. The rows come
// from the one CRM read (lib/crm/pipeline.ts getDeals, getStages, getSpaceTasks), so a deal's stage and
// to-dos here are the ones its full page and the pipeline board show.

import type { CrmDeal, CrmStage, SpaceTask, StageKind } from './pipeline-core'

/** One to-do on a deal, as the deal drawer lists it. */
type ProjectDealTodo = { id: string; title: string; dueAt: string | null; done: boolean }

/** One deal as the Projects page and its drawer draw it. Plain data, safe to hand to a client. */
export type ProjectDeal = {
  id: string
  updatedAt?: string
  title: string
  contactName: string | null
  value: number
  currency: string
  status: StageKind
  stageId: string | null
  ownerId: string | null
  ownerName: string | null
  expectedCloseDate: string | null
  closedAt: string | null
  todos: ProjectDealTodo[]
  /** The deal's own full page (lib/crm/deal-href.ts). */
  href: string
}

type DealColumn = { key: string; label: string; kind: StageKind; deals: ProjectDeal[] }

/** How long a won or lost deal stays on the board after it closes. */
const CLOSED_DEAL_DAYS = 30

/** Fold the CRM rows into the page's deals. `hrefFor` names each deal's full page. */
export function projectDeals(
  deals: readonly CrmDeal[],
  tasks: readonly SpaceTask[],
  hrefFor: (dealId: string) => string,
): ProjectDeal[] {
  const todosByDeal = new Map<string, ProjectDealTodo[]>()
  for (const t of tasks) {
    if (!t.deal_id) continue
    const list = todosByDeal.get(t.deal_id) ?? []
    list.push({ id: t.id, title: t.title, dueAt: t.due_at, done: t.completed_at !== null })
    todosByDeal.set(t.deal_id, list)
  }
  return deals.map((d) => ({
    id: d.id,
    title: d.title,
    updatedAt: d.updated_at,
    contactName: d.contact_name,
    value: d.value,
    currency: d.currency,
    status: d.status,
    stageId: d.stage_id,
    ownerId: d.owner_id,
    ownerName: d.owner?.display_name ?? null,
    expectedCloseDate: d.expected_close_date,
    closedAt: d.closed_at,
    // Open to-dos first, soonest due first; finished ones after.
    todos: (todosByDeal.get(d.id) ?? []).sort(
      (a, b) => Number(a.done) - Number(b.done) || (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999'),
    ),
    href: hrefFor(d.id),
  }))
}

/** True while a deal belongs on the board: open, or closed within CLOSED_DEAL_DAYS. */
export function dealIsCurrent(deal: Pick<ProjectDeal, 'status' | 'closedAt'>, now: Date): boolean {
  if (deal.status === 'open') return true
  if (!deal.closedAt) return false
  return now.getTime() - new Date(deal.closedAt).getTime() <= CLOSED_DEAL_DAYS * 86_400_000
}

/**
 * The Deals board: one column per pipeline stage, in the pipeline's order. A deal with no stage, or a
 * stage that is gone, sits in the first open stage. Won and lost deals show for CLOSED_DEAL_DAYS after
 * they close, then leave the board (they stay on the CRM).
 */
export function buildDealColumns(stages: readonly CrmStage[], deals: readonly ProjectDeal[], now: Date): DealColumn[] {
  const ordered = [...stages].sort((a, b) => a.sort_order - b.sort_order)
  const columns: DealColumn[] = ordered.map((s) => ({ key: s.id, label: s.name, kind: s.kind, deals: [] }))
  const byId = new Map(columns.map((c) => [c.key, c]))
  const fallback = columns.find((c) => c.kind === 'open') ?? columns[0]
  for (const d of deals) {
    if (!dealIsCurrent(d, now)) continue
    const col = (d.stageId ? byId.get(d.stageId) : undefined) ?? fallback
    col?.deals.push(d)
  }
  return columns
}

/** "3 of 5 to-dos done", or "No to-dos". */
export function dealTodoLine(todos: readonly ProjectDealTodo[]): string {
  if (todos.length === 0) return 'No to-dos'
  return `${todos.filter((t) => t.done).length} of ${todos.length} to-dos done`
}
