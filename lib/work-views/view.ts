// THE WORK VIEW (owner 2026-12-15: "I want to be able to see different views... I want there to be
// controls everywhere... minimal control sets and maximum ease of use"). The pure half of the one view
// bar: how a screen's rows are GROUPED, FILTERED and SORTED, read from and written to the address so any
// view is a link. No React, no Supabase.
//
// One small control set, the same on every work screen: Group, Filter (who, status) and Sort. The rows
// stay where they live (space_plans, crm_tasks); this file only decides which show, in what order, under
// which heading. A screen hands in plain facts about each row (`WorkRow`) and gets the groups back.

const WORK_GROUPS = ['type', 'status', 'owner', 'week', 'label', 'priority', 'project', 'none'] as const
/** The groupings a screen of projects can draw. Due week and Project belong to a screen of to-dos. */
export const PROJECT_WORK_GROUPS = ['type', 'status', 'owner', 'week', 'label', 'none'] as const satisfies readonly WorkGroup[]
export type WorkGroup = (typeof WORK_GROUPS)[number]

export const WORK_SORTS = ['default', 'date', 'changed', 'priority', 'title', 'owner', 'todos'] as const
/** The sorts a screen of projects offers. Priority is a to-do's. */
export const PROJECT_WORK_SORTS = ['default', 'date', 'changed', 'title', 'owner', 'todos'] as const satisfies readonly WorkSort[]
export type WorkSort = (typeof WORK_SORTS)[number]

const WORK_STATUS_FILTERS = ['any', 'active', 'overdue', 'deferred', 'done', 'todo', 'doing'] as const
/** A project's statuses. To do and Doing are a to-do's (lib/work-views/todo-view.ts). */
export const PROJECT_STATUS_FILTERS = ['any', 'active', 'overdue', 'deferred', 'done'] as const satisfies readonly WorkStatusFilter[]
export type WorkStatusFilter = (typeof WORK_STATUS_FILTERS)[number]

export const WORK_GROUP_LABELS: Record<WorkGroup, string> = { type: 'Type', status: 'Status', owner: 'Owner', week: 'Due week', label: 'Label', priority: 'Priority', project: 'Project', none: 'No groups' }
export const WORK_SORT_LABELS: Record<WorkSort, string> = {
  default: 'Needs a date first',
  date: 'Next date',
  changed: 'Last changed',
  priority: 'Priority',
  title: 'Title',
  owner: 'Owner',
  todos: 'To-dos left',
}
export const WORK_STATUS_FILTER_LABELS: Record<WorkStatusFilter, string> = {
  any: 'Any status',
  active: 'Active',
  overdue: 'Overdue',
  deferred: 'Deferred',
  done: 'Done',
  todo: 'To do',
  doing: 'Doing',
}

/** The owner filter's two words that are not a person's id. */
export const OWNER_ANYONE = 'anyone'
export const OWNER_ME = 'me'

export interface WorkView {
  group: WorkGroup
  sort: WorkSort
  /** `anyone`, `me`, or a profile id. */
  owner: string
  status: WorkStatusFilter
}

export const DEFAULT_WORK_VIEW: WorkView = { group: 'type', sort: 'default', owner: OWNER_ANYONE, status: 'any' }

function oneOf<T extends string>(list: readonly T[], raw: string | null | undefined, fallback: T): T {
  return (list as readonly string[]).includes(raw ?? '') ? (raw as T) : fallback
}

/** The view an address asked for. Anything it does not name, or names wrongly, takes the default. A layout
 *  can have its own plain grouping (a Board groups by status, a List by type): `defaultGroup` is what the
 *  address means when it names none. */
export function parseWorkView(get: (key: string) => string | null | undefined, defaultGroup: WorkGroup = DEFAULT_WORK_VIEW.group): WorkView {
  const owner = (get('owner') ?? '').trim()
  return {
    group: oneOf(WORK_GROUPS, get('group'), defaultGroup),
    sort: oneOf(WORK_SORTS, get('sort'), DEFAULT_WORK_VIEW.sort),
    owner: owner && owner.length <= 64 ? owner : OWNER_ANYONE,
    status: oneOf(WORK_STATUS_FILTERS, get('status'), DEFAULT_WORK_VIEW.status),
  }
}

/** The address pairs for a view, leaving out every default so the plain link stays plain. */
export function workViewQuery(view: Partial<WorkView> | null | undefined, defaultGroup: WorkGroup = DEFAULT_WORK_VIEW.group): [string, string][] {
  const out: [string, string][] = []
  if (!view) return out
  if (view.group && view.group !== defaultGroup) out.push(['group', view.group])
  if (view.sort && view.sort !== DEFAULT_WORK_VIEW.sort) out.push(['sort', view.sort])
  if (view.owner && view.owner !== OWNER_ANYONE) out.push(['owner', view.owner])
  if (view.status && view.status !== DEFAULT_WORK_VIEW.status) out.push(['status', view.status])
  return out
}

/** True when the view narrows or reorders anything: the bar then offers Reset. */
export function isCustomWorkView(view: WorkView, defaultGroup: WorkGroup = DEFAULT_WORK_VIEW.group): boolean {
  return workViewQuery(view, defaultGroup).length > 0
}

/** The plain facts a row gives the bar. Every screen maps its own rows onto this. */
export interface WorkRow {
  id: string
  title: string
  status: 'active' | 'deferred' | 'done'
  overdue: boolean
  ownerId: string | null
  /** YYYY-MM-DD of the next thing on the calendar, or null. */
  nextDate: string | null
  todoCount: number
  todoDone: number
  /** The row's Labels, for grouping by label. */
  labels?: readonly string[]
  /** When the row last changed (ISO), for the Last changed sort. */
  updatedAt?: string | null
}

/** True when the row passes the view's who and status filters. `viewerId` resolves "me". */
export function matchesWorkView(row: Pick<WorkRow, 'status' | 'overdue' | 'ownerId'>, view: Pick<WorkView, 'owner' | 'status'>, viewerId: string | null): boolean {
  if (view.owner !== OWNER_ANYONE) {
    const want = view.owner === OWNER_ME ? viewerId : view.owner
    if (!want || row.ownerId !== want) return false
  }
  if (view.status === 'any') return true
  if (view.status === 'overdue') return row.overdue
  return row.status === view.status
}

const byTitle = (a: Pick<WorkRow, 'title'>, b: Pick<WorkRow, 'title'>) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })

/** The rows in the view's order. `default` keeps the order they came in (the screen's own), and every
 *  other sort is stable, so equal rows keep that order too. Rows with nothing to sort on go last. */
export function sortWorkRows<R extends WorkRow>(rows: readonly R[], sort: WorkSort, ownerName: (id: string | null) => string = () => ''): R[] {
  if (sort === 'default') return [...rows]
  const keyed = rows.map((row, at) => ({ row, at }))
  const cmp = (a: R, b: R): number => {
    if (sort === 'title') return byTitle(a, b)
    if (sort === 'date') {
      if (a.nextDate && b.nextDate) return a.nextDate.localeCompare(b.nextDate)
      return a.nextDate ? -1 : b.nextDate ? 1 : 0
    }
    if (sort === 'owner') {
      const an = ownerName(a.ownerId)
      const bn = ownerName(b.ownerId)
      if (an && bn) return an.localeCompare(bn, undefined, { sensitivity: 'base' })
      return an ? -1 : bn ? 1 : 0
    }
    if (sort === 'changed') return (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')
    // To-dos left, most first: the project with the most open work leads.
    return b.todoCount - b.todoDone - (a.todoCount - a.todoDone)
  }
  return keyed.sort((a, b) => cmp(a.row, b.row) || a.at - b.at).map((k) => k.row)
}

// ── Due week: one reading for projects and to-dos ────────────────────────────────────────────────
export const DUE_WEEK_ORDER = ['overdue', 'this', 'next', 'later', 'none'] as const
export type DueWeekKey = (typeof DUE_WEEK_ORDER)[number]
export const DUE_WEEK_LABELS: Record<DueWeekKey, string> = { overdue: 'Overdue', this: 'This week', next: 'Next week', later: 'Later', none: 'No date' }

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00.000Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** The week a day reads under, Monday to Sunday: Overdue, This week, Next week, Later or No date. */
export function dueWeekKey(day: string | null, overdue: boolean, today: string): DueWeekKey {
  if (overdue) return 'overdue'
  if (!day) return 'none'
  const start = addDays(today, -((new Date(`${today}T12:00:00.000Z`).getUTCDay() + 6) % 7))
  if (day < addDays(start, 7)) return 'this'
  if (day < addDays(start, 14)) return 'next'
  return 'later'
}

// ── Show: which List columns a view draws ────────────────────────────────────────────────────────
/** The columns a view hides, read from the address word `hide` ("type-labels", or "none" for nothing
 *  hidden). A word that is not one of the screen's columns is dropped. Absent takes the screen's own. */
export function parseHiddenColumns<C extends string>(raw: string | null | undefined, columns: readonly C[], defaults: readonly C[]): C[] {
  if (raw == null || raw === '') return [...defaults]
  if (raw === 'none') return []
  const want = new Set(raw.split('-'))
  return columns.filter((c) => want.has(c))
}

/** The address word for a set of hidden columns, or null when it is the screen's own. */
export function hiddenColumnsWord<C extends string>(hidden: readonly C[], columns: readonly C[], defaults: readonly C[]): string | null {
  const now = columns.filter((c) => hidden.includes(c))
  const base = columns.filter((c) => defaults.includes(c))
  if (now.join('-') === base.join('-')) return null
  return now.length ? now.join('-') : 'none'
}

interface WorkRowGroup<R> {
  key: string
  label: string
  rows: R[]
}

const STATUS_ORDER = ['overdue', 'active', 'deferred', 'done'] as const
const STATUS_GROUP_LABELS: Record<(typeof STATUS_ORDER)[number], string> = { overdue: 'Overdue', active: 'Active', deferred: 'Deferred', done: 'Done' }

/** The rows under the headings the view groups by. Empty groups are left out. Grouping by type is the
 *  screen's own (it knows its types), so it hands in `typeOf` and the order the types read in. */
export function groupWorkRows<R extends WorkRow>(
  rows: readonly R[],
  group: WorkGroup,
  ctx: {
    typeOf?: (row: R) => { key: string; label: string }
    typeOrder?: readonly string[]
    ownerName: (id: string | null) => string
    allLabel?: string
    /** Today as YYYY-MM-DD, for grouping by due week. */
    today?: string
  },
): WorkRowGroup<R>[] {
  if (group === 'none') return rows.length ? [{ key: 'all', label: ctx.allLabel ?? 'Everything', rows: [...rows] }] : []
  const buckets = new Map<string, WorkRowGroup<R>>()
  const put = (key: string, label: string, row: R) => {
    const g = buckets.get(key) ?? { key, label, rows: [] }
    g.rows.push(row)
    buckets.set(key, g)
  }
  for (const row of rows) {
    if (group === 'status') {
      const key = row.overdue ? 'overdue' : row.status
      put(key, STATUS_GROUP_LABELS[key], row)
    } else if (group === 'owner') {
      const name = ctx.ownerName(row.ownerId)
      put(row.ownerId && name ? row.ownerId : 'nobody', row.ownerId && name ? name : 'No owner yet', row)
    } else if (group === 'type') {
      const t = ctx.typeOf?.(row) ?? { key: 'all', label: ctx.allLabel ?? 'Everything' }
      put(t.key, t.label, row)
    } else if (group === 'week' && ctx.today) {
      const key = dueWeekKey(row.nextDate, row.overdue, ctx.today)
      put(key, DUE_WEEK_LABELS[key], row)
    } else if (group === 'label') {
      // A row with several labels reads under each, so a label's group is everything that wears it.
      const labels = row.labels?.length ? row.labels : null
      if (labels) for (const l of labels) put(`l:${l.toLowerCase()}`, l, row)
      else put('none', 'No label', row)
    } else {
      // Priority and Project are a to-do screen's groups; a project row has neither.
      put('all', ctx.allLabel ?? 'Everything', row)
    }
  }
  const out = [...buckets.values()]
  if (group === 'status') return out.sort((a, b) => STATUS_ORDER.indexOf(a.key as never) - STATUS_ORDER.indexOf(b.key as never))
  if (group === 'week') return out.sort((a, b) => DUE_WEEK_ORDER.indexOf(a.key as DueWeekKey) - DUE_WEEK_ORDER.indexOf(b.key as DueWeekKey))
  if (group === 'label') return out.sort((a, b) => (a.key === 'none' ? 1 : b.key === 'none' ? -1 : a.label.localeCompare(b.label, undefined, { sensitivity: 'base' })))
  if (group === 'owner') return out.sort((a, b) => (a.key === 'nobody' ? 1 : b.key === 'nobody' ? -1 : a.label.localeCompare(b.label, undefined, { sensitivity: 'base' })))
  const order = ctx.typeOrder ?? []
  const rank = (k: string) => (order.indexOf(k) === -1 ? order.length : order.indexOf(k))
  return out.sort((a, b) => rank(a.key) - rank(b.key))
}
