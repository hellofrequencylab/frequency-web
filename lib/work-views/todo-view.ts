// THE TO-DOS SCREEN, the pure half (Projects redesign build brief, step 2: "opens List grouped by due
// week, filtered Mine"). A to-do is a crm_tasks row; this file decides which show, under which heading
// and in what order, from the same address words the view bar writes (lib/work-views/view.ts). No React,
// no Supabase.

import { isOpenTask, type TaskPriority, type TaskStatus } from '@/lib/crm/tasks-core'
import { DUE_WEEK_LABELS, DUE_WEEK_ORDER, OWNER_ANYONE, OWNER_ME, dueWeekKey, type DueWeekKey, type WorkGroup, type WorkSort, type WorkStatusFilter, type WorkView } from './view'

/** The groupings the To-dos screen can draw, and the one it opens in. */
export const TODO_GROUPS = ['week', 'project', 'owner', 'status', 'priority', 'label', 'none'] as const satisfies readonly WorkGroup[]
export const TODO_DEFAULT_GROUP: WorkGroup = 'week'
/** `any` reads "To do and Doing" here: a done to-do shows only when someone asks for Done. */
export const TODO_STATUS_FILTERS = ['any', 'todo', 'doing', 'overdue', 'done'] as const satisfies readonly WorkStatusFilter[]
export const TODO_STATUS_FILTER_LABELS: Partial<Record<WorkStatusFilter, string>> = { any: 'To do and Doing' }
export const TODO_SORTS = ['default', 'priority', 'changed', 'title', 'owner'] as const satisfies readonly WorkSort[]

/** The facts a to-do row can show (Show). The title and its checkbox always show. Labels and the estimate
 *  start hidden. */
export const TODO_COLUMNS = ['owner', 'status', 'due', 'priority', 'labels', 'estimate'] as const
type TodoColumn = (typeof TODO_COLUMNS)[number]
export const TODO_COLUMN_LABELS: Record<TodoColumn, string> = { owner: 'Owner', status: 'Status', due: 'Due', priority: 'Priority', labels: 'Labels', estimate: 'Estimate' }
export const TODO_HIDDEN: readonly TodoColumn[] = ['labels', 'estimate']

/** An estimate in plain words: "45m", "2h", "1h 30m". */
export function estimateLabel(minutes: number | null | undefined): string | null {
  if (!minutes || minutes <= 0) return null
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return [h ? `${h}h` : '', m ? `${m}m` : ''].filter(Boolean).join(' ')
}

/** The screen opens on the viewer's own to-dos, so "everyone" is the word the address has to say. */
export function parseTodoOwner(raw: string | null | undefined): string {
  const owner = (raw ?? '').trim()
  if (!owner) return OWNER_ME
  return owner.length <= 64 ? owner : OWNER_ME
}

/** The address pairs for a To-dos view, leaving out every default. */
export function todoViewQuery(view: WorkView, loose = false, hide: string | null = null): [string, string][] {
  const out: [string, string][] = []
  if (view.group !== TODO_DEFAULT_GROUP) out.push(['group', view.group])
  if (view.sort !== 'default') out.push(['sort', view.sort])
  if (view.owner !== OWNER_ME) out.push(['owner', view.owner])
  if (view.status !== 'any') out.push(['status', view.status])
  if (hide) out.push(['hide', hide])
  if (loose) out.push(['kind', 'loose'])
  return out
}

/** The plain facts the screen needs about one to-do. */
export interface TodoRow {
  id: string
  title: string
  status: TaskStatus
  /** YYYY-MM-DD, or null for no date. */
  dueDay: string | null
  assigneeId: string | null
  planId: string | null
  planTitle: string | null
  priority: TaskPriority | null
  labels?: readonly string[]
  updatedAt?: string | null
}

/** Whether an open to-do's day has passed. */
export function todoOverdue(row: Pick<TodoRow, 'status' | 'dueDay'>, today: string): boolean {
  return isOpenTask(row.status) && row.dueDay !== null && row.dueDay < today
}

/** True when the to-do passes the view's who and status filters. */
export function matchesTodoView(row: TodoRow, view: Pick<WorkView, 'owner' | 'status'>, viewerId: string | null, today: string, loose = false): boolean {
  if (loose && row.planId) return false
  if (view.owner !== OWNER_ANYONE) {
    const want = view.owner === OWNER_ME ? viewerId : view.owner
    if (!want || row.assigneeId !== want) return false
  }
  if (view.status === 'done') return row.status === 'done'
  if (!isOpenTask(row.status)) return false
  if (view.status === 'todo') return row.status === 'open'
  if (view.status === 'doing') return row.status === 'doing'
  if (view.status === 'overdue') return todoOverdue(row, today)
  return true
}

/** The due week a to-do reads under: Overdue, This week, Next week, Later or No date. */
export function todoDueWeek(row: Pick<TodoRow, 'status' | 'dueDay'>, today: string): DueWeekKey {
  return dueWeekKey(row.dueDay, todoOverdue(row, today), today)
}

const PRIORITY_RANK: Record<TaskPriority, number> = { urgent: 0, high: 1, medium: 2, low: 3 }
const PRIORITY_GROUP_LABELS: Record<TaskPriority, string> = { urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low' }

const STATUS_ORDER: readonly TaskStatus[] = ['doing', 'open', 'snoozed', 'done']
/** A to-do's status in words. */
export const TODO_STATUS_LABELS: Record<TaskStatus, string> = { open: 'To do', doing: 'Doing', done: 'Done', snoozed: 'Snoozed' }

const byTitle = (a: TodoRow, b: TodoRow) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })

/** The to-dos in the view's order. The plain order is by due day, soonest first, undated last. */
export function sortTodoRows(rows: readonly TodoRow[], sort: WorkSort, ownerName: (id: string | null) => string): TodoRow[] {
  const keyed = rows.map((row, at) => ({ row, at }))
  const cmp = (a: TodoRow, b: TodoRow): number => {
    if (sort === 'title') return byTitle(a, b)
    if (sort === 'changed') return (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')
    if (sort === 'priority') {
      const d = (a.priority ? PRIORITY_RANK[a.priority] : 4) - (b.priority ? PRIORITY_RANK[b.priority] : 4)
      if (d) return d
    } else if (sort === 'owner') {
      const an = ownerName(a.assigneeId)
      const bn = ownerName(b.assigneeId)
      if (an && bn) return an.localeCompare(bn, undefined, { sensitivity: 'base' })
      return an ? -1 : bn ? 1 : 0
    }
    if (a.dueDay && b.dueDay) return a.dueDay.localeCompare(b.dueDay)
    return a.dueDay ? -1 : b.dueDay ? 1 : 0
  }
  return keyed.sort((a, b) => cmp(a.row, b.row) || a.at - b.at).map((k) => k.row)
}

interface TodoGroup {
  key: string
  label: string
  rows: TodoRow[]
}

/** The to-dos under the headings the view groups by. Empty groups are left out. */
export function groupTodoRows(rows: readonly TodoRow[], group: WorkGroup, ctx: { today: string; ownerName: (id: string | null) => string }): TodoGroup[] {
  if (rows.length === 0) return []
  const buckets = new Map<string, TodoGroup>()
  const put = (key: string, label: string, row: TodoRow) => {
    const g = buckets.get(key) ?? { key, label, rows: [] }
    g.rows.push(row)
    buckets.set(key, g)
  }
  for (const row of rows) {
    if (group === 'week') {
      const key = todoDueWeek(row, ctx.today)
      put(key, DUE_WEEK_LABELS[key], row)
    } else if (group === 'project') {
      put(row.planId ?? 'loose', row.planId ? (row.planTitle ?? 'A project') : 'No project', row)
    } else if (group === 'owner') {
      const name = ctx.ownerName(row.assigneeId)
      put(row.assigneeId && name ? row.assigneeId : 'nobody', row.assigneeId && name ? name : 'Nobody yet', row)
    } else if (group === 'status') {
      put(row.status, TODO_STATUS_LABELS[row.status], row)
    } else if (group === 'priority') {
      put(row.priority ?? 'none', row.priority ? PRIORITY_GROUP_LABELS[row.priority] : 'No priority', row)
    } else if (group === 'label') {
      if (row.labels?.length) for (const l of row.labels) put(`l:${l.toLowerCase()}`, l, row)
      else put('none', 'No label', row)
    } else {
      put('all', 'All to-dos', row)
    }
  }
  const out = [...buckets.values()]
  const last = (key: string) => (a: TodoGroup, b: TodoGroup) => (a.key === key ? 1 : b.key === key ? -1 : a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }))
  if (group === 'week') return out.sort((a, b) => DUE_WEEK_ORDER.indexOf(a.key as DueWeekKey) - DUE_WEEK_ORDER.indexOf(b.key as DueWeekKey))
  if (group === 'status') return out.sort((a, b) => STATUS_ORDER.indexOf(a.key as TaskStatus) - STATUS_ORDER.indexOf(b.key as TaskStatus))
  if (group === 'priority') return out.sort((a, b) => (a.key === 'none' ? 4 : PRIORITY_RANK[a.key as TaskPriority]) - (b.key === 'none' ? 4 : PRIORITY_RANK[b.key as TaskPriority]))
  if (group === 'label') return out.sort(last('none'))
  if (group === 'project') return out.sort(last('loose'))
  if (group === 'owner') return out.sort(last('nobody'))
  return out
}

/** The To-dos screen's starters. The plain screen is the viewer's own open to-dos. */
export const TODOS_STARTER_VIEWS: readonly { key: string; name: string; query: Record<string, string> }[] = [
  { key: 'everyone', name: 'Everyone', query: { owner: 'anyone' } },
  { key: 'mywork', name: 'My work, all Spaces', query: { view: 'mywork' } },
  { key: 'load', name: 'Team load', query: { view: 'load' } },
  { key: 'doing', name: 'Doing', query: { status: 'doing' } },
  { key: 'overdue', name: 'Overdue', query: { owner: 'anyone', status: 'overdue' } },
  { key: 'loose', name: 'No project', query: { owner: 'anyone', kind: 'loose' } },
]
