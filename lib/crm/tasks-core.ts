// CRM TASKS, the pure half — vocabulary, builders, filters and counts for `crm_tasks` (ADR-628).
//
// 🔴 WHY THIS IS ITS OWN FILE (LIVE-037, and lib/spaces/membership-core.ts is the precedent).
// lib/crm/tasks.ts documented itself as two halves in its own header — "the PURE builders +
// filters have no Supabase/Next imports, so they are unit-testable in isolation" — and that was
// true of the CODE and false of the FILE. The IO half imports `createAdminClient`, so ANY client
// component importing `filterTasks` for its own list pulled the SERVICE-ROLE client into the
// browser graph. The Space to-do inbox (HYG-117) is the first client caller these helpers ever
// had, and it made the latent seam a real one.
//
// Everything here is re-exported from lib/crm/tasks.ts, so no server caller changes.
// CLIENT code must import from HERE.

import { HOME_TZ } from '@/lib/time/home-zone'

// ── Vocabulary (kept in lock-step with the code default in the migration) ─────────────────────────

export type TaskStatus = 'open' | 'doing' | 'done' | 'snoozed'
export const TASK_STATUSES: readonly TaskStatus[] = ['open', 'doing', 'done', 'snoozed']

/** The statuses that mean "still to do". Doing is open work somebody has started, so EVERY count of
 *  open to-dos (Today, the digest, workload, a project's "3 left") reads this list and never the
 *  single word 'open' (Projects redesign build brief, step 2). Queries use `.in('status', ...)`. */
export const OPEN_TASK_STATUSES: readonly TaskStatus[] = ['open', 'doing']

/** Whether a to-do is still to do: To do or Doing. */
export function isOpenTask(status: string | null | undefined): boolean {
  return status === 'open' || status === 'doing'
}

/** The filter buckets the Tasks surface offers (mine / all / overdue / by-contact). Pure `filterTasks`
 *  reads one of these against a caller's viewer id + an optional contact id. */
type TaskFilter = 'mine' | 'all' | 'overdue' | 'by-contact' | 'by-plan'
export const TASK_FILTERS: readonly TaskFilter[] = ['mine', 'all', 'overdue', 'by-contact', 'by-plan']

/** Where a Plan to-do sits around the Production date (crm_tasks.phase, calendar suite pass 2). */
type TaskPhase = 'before' | 'day_of' | 'after'
const TASK_PHASES: readonly TaskPhase[] = ['before', 'day_of', 'after']

/** How much a to-do matters (crm_tasks.priority, 20270350020000). Null means nobody set one. */
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent'
const TASK_PRIORITIES: readonly TaskPriority[] = ['urgent', 'high', 'medium', 'low']
export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = { urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low' }

/** A stored or posted priority, or null when it is not one of the four words. */
export function normalizePriority(raw: unknown): TaskPriority | null {
  return typeof raw === 'string' && (TASK_PRIORITIES as readonly string[]).includes(raw) ? (raw as TaskPriority) : null
}

/** The most minutes one estimate may hold: a week of work, which is far past any one to-do. */
const MAX_EST_MINUTES = 10_080

const MAX_TITLE_LEN = 200
const MAX_NOTES_LEN = 4_000

/** What a caller (a server action) hands in to create one task. camelCase; normalized and validated
 *  by `buildTaskInsert`. */
export interface CreateTaskInput {
  /** The staff member who should do it (defaults to the creator when omitted). */
  assigneeProfileId?: string | null
  /** The staff member filing the task (audit). */
  createdBy: string
  title: string
  notes?: string | null
  /** ISO timestamp the follow-up is due (optional). */
  dueAt?: string | null
  /** The contact this follow-up is about (optional: a standalone to-do has none). */
  contactId?: string | null
  /** When set, this follow-up belongs to a Space Plan (ADR-1386). */
  planId?: string | null
  /** Days before (negative) or after (positive) the Production date. */
  dueOffsetDays?: number | null
  /** Stored phase (Before / Day of / After). Omit to derive it from `dueOffsetDays`. */
  phase?: string | null
  /** Estimated effort in minutes (Team this week). */
  estMinutes?: number | null
  /** Minute of the day the to-do starts, in the Space time zone (0 to 1439). */
  startMinute?: number | null
  /** Low, medium, high or urgent. Omit for none. */
  priority?: string | null
  /** Treat the same to-do from the same person within a couple of minutes as a retry, not a second one. */
  once?: boolean
}

/** One task row as the app consumes it (camelCase). */
export interface CrmTask {
  id: string
  spaceId: string | null
  contactId: string | null
  assigneeProfileId: string | null
  title: string
  notes: string | null
  dueAt: string | null
  status: TaskStatus
  createdBy: string | null
  createdAt: string
  updatedAt: string
  planId: string | null
  /** The deal a pipeline follow-up belongs to (SCAN-1380), or null for a Plan / standalone to-do.
   *  Optional so a row built before it was read still satisfies the type. */
  dealId?: string | null
  dueOffsetDays: number | null
  /** Stored phase, or null when it is derived from `dueOffsetDays` (see `taskPhase`). Optional so
   *  a row built before the calendar suite migration still satisfies the type. */
  phase?: TaskPhase | null
  /** Estimated effort in minutes, or null when not estimated. */
  estMinutes?: number | null
  /** Minute of the day (0 to 1439) the to-do starts, or null for no block of its own. */
  startMinute?: number | null
  /** Set on a to-do of a Plan another Space shared with the viewer's Space (LIVE-544): that host
   *  Space's name, so the inbox can say whose Plan it is. Absent on this Space's own rows. */
  sharedFrom?: string | null
  /** Low, medium, high or urgent, or null when nobody set one. */
  priority?: TaskPriority | null
  /** The to-do's Labels (plain words). */
  labels?: string[]
}

/** The snake_case row shape written to `crm_tasks` (what the insert sends). */
export interface TaskInsert {
  space_id: string | null
  contact_id: string | null
  assignee_profile_id: string | null
  title: string
  notes: string | null
  due_at: string | null
  status: TaskStatus
  created_by: string
  plan_id?: string | null
  due_offset_days?: number | null
  phase?: TaskPhase | null
  est_minutes?: number | null
  start_minute?: number | null
  priority?: TaskPriority | null
}

function oneLine(raw: unknown, cap: number): string | null {
  if (typeof raw !== 'string') return null
  const clean = raw.replace(/\s+/g, ' ').trim().slice(0, cap)
  return clean.length ? clean : null
}

function multiLine(raw: unknown, cap: number): string | null {
  if (typeof raw !== 'string') return null
  const clean = raw.trim().slice(0, cap)
  return clean.length ? clean : null
}

// ── Calendar suite columns (phase, estimate, start time): pure normalizers ────────────────────────

/** A phase the column accepts, or null. Anything else (a typo, a future value) is dropped, never
 *  passed to the database to fail its check. */
export function normalizePhase(raw: unknown): TaskPhase | null {
  return typeof raw === 'string' && (TASK_PHASES as readonly string[]).includes(raw) ? (raw as TaskPhase) : null
}

/** A whole number of minutes, 0 to a week, or null. A negative, fractional or non-numeric estimate
 *  is not estimated, rather than rounded into a number nobody typed. */
export function normalizeEstMinutes(raw: unknown): number | null {
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw <= MAX_EST_MINUTES ? raw : null
}

/** A minute of the day, 0 to 1439, or null. 1440 is the next day, not a start time. */
export function normalizeStartMinute(raw: unknown): number | null {
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw <= 1439 ? raw : null
}

/** The phase a to-do shows: the stored one, else derived from its relative due date (before the
 *  Production date, on it, after it), else null for a to-do with neither. Pure. */
export function taskPhase(task: Pick<CrmTask, 'phase' | 'dueOffsetDays'>): TaskPhase | null {
  const stored = normalizePhase(task.phase)
  if (stored) return stored
  const offset = task.dueOffsetDays
  if (typeof offset !== 'number' || !Number.isInteger(offset)) return null
  return offset < 0 ? 'before' : offset === 0 ? 'day_of' : 'after'
}

/** The planning fields a person edits on an existing to-do, as the caller names them. A key left
 *  out is left alone; `null` clears the column. */
export interface TaskPlanningPatch {
  phase?: string | null
  estMinutes?: number | null
  startMinute?: number | null
}

/**
 * The column patch for a planning edit, or `null` when it names nothing writable or names a value
 * the columns would refuse (so the caller says "that is not a valid estimate" instead of passing a
 * constraint violation up). An explicit `null` clears. Pure and deterministic.
 */
export function buildTaskPlanningPatch(input: TaskPlanningPatch, now: number = Date.now()): Record<string, unknown> | null {
  const patch: Record<string, unknown> = {}
  if ('phase' in input) {
    if (input.phase !== null && normalizePhase(input.phase) === null) return null
    patch.phase = input.phase ?? null
  }
  if ('estMinutes' in input) {
    if (input.estMinutes !== null && normalizeEstMinutes(input.estMinutes) === null) return null
    patch.est_minutes = input.estMinutes ?? null
  }
  if ('startMinute' in input) {
    if (input.startMinute !== null && normalizeStartMinute(input.startMinute) === null) return null
    patch.start_minute = input.startMinute ?? null
  }
  if (Object.keys(patch).length === 0) return null
  patch.updated_at = new Date(now).toISOString()
  return patch
}

// ── PURE: validate + normalize one row (no IO, fully testable) ────────────────────────────────────

/**
 * Build the snake_case insert row from a caller's input, or return `null` when the input is invalid
 * (a missing creator or a blank title). FAIL-CLOSED: the assignee defaults to the creator, the status
 * is always the fresh 'open', and copy fields are trimmed + length-capped. Pure and deterministic.
 */
export function buildTaskInsert(input: CreateTaskInput, spaceId?: string | null): TaskInsert | null {
  const createdBy = typeof input.createdBy === 'string' ? input.createdBy.trim() : ''
  const title = oneLine(input.title, MAX_TITLE_LEN)
  if (!createdBy || !title) return null

  const assignee =
    typeof input.assigneeProfileId === 'string' && input.assigneeProfileId.trim().length
      ? input.assigneeProfileId.trim()
      : createdBy

  const contactId =
    typeof input.contactId === 'string' && input.contactId.trim().length ? input.contactId.trim() : null

  const planId =
    typeof input.planId === 'string' && input.planId.trim().length ? input.planId.trim() : null

  const dueOffset =
    typeof input.dueOffsetDays === 'number' && Number.isInteger(input.dueOffsetDays) ? input.dueOffsetDays : null

  const phase = normalizePhase(input.phase)
  const estMinutes = normalizeEstMinutes(input.estMinutes)
  const startMinute = normalizeStartMinute(input.startMinute)
  const priority = normalizePriority(input.priority)

  const dueAt =
    typeof input.dueAt === 'string' && !Number.isNaN(Date.parse(input.dueAt))
      ? new Date(input.dueAt).toISOString()
      : null

  return {
    space_id: typeof spaceId === 'string' && spaceId.trim().length ? spaceId.trim() : null,
    contact_id: contactId,
    assignee_profile_id: assignee,
    title,
    notes: multiLine(input.notes, MAX_NOTES_LEN),
    due_at: dueAt,
    status: 'open',
    created_by: createdBy,
    plan_id: planId,
    due_offset_days: dueOffset,
    // Only the keys a caller actually set: a to-do with no planning fields writes the same row it
    // always did, so the insert does not name a column it has no reason to touch.
    ...(phase === null ? {} : { phase }),
    ...(estMinutes === null ? {} : { est_minutes: estMinutes }),
    ...(startMinute === null ? {} : { start_minute: startMinute }),
    ...(priority === null ? {} : { priority }),
  }
}

/** Whether a task is OVERDUE: open (not done/snoozed) with a due date already in the past. Pure; takes
 *  `now` so it is deterministic in tests. A task with no due date is never overdue. */
export function isOverdue(task: Pick<CrmTask, 'status' | 'dueAt'>, now: number = Date.now()): boolean {
  if (!isOpenTask(task.status)) return false
  if (!task.dueAt) return false
  const due = Date.parse(task.dueAt)
  if (Number.isNaN(due)) return false
  // A to-do due on a day is stored at noon UTC, which is 4am in California. It is late once that day is over,
  // not from breakfast on the day itself (LIVE-4726).
  const iso = new Date(due).toISOString()
  if (iso.endsWith('T12:00:00.000Z')) {
    return iso.slice(0, 10) < new Date(now).toLocaleDateString('en-CA', { timeZone: HOME_TZ })
  }
  return due < now
}

/** Filter a list of tasks by one of the surface buckets. Pure and deterministic.
 *  - `mine`: open/snoozed tasks assigned to `viewerId` (the caller's own live queue).
 *  - `all`: every task (no assignee/status filter).
 *  - `overdue`: tasks that are open + past due (isOverdue).
 *  - `by-contact`: tasks for `contactId` (all statuses); empty when no contactId is given.
 *  Done tasks are dropped from `mine` so the working queue is not cluttered by finished work. */
export function filterTasks(
  tasks: readonly CrmTask[],
  filter: TaskFilter,
  opts: { viewerId?: string | null; contactId?: string | null; planId?: string | null; now?: number } = {},
): CrmTask[] {
  const list = tasks ?? []
  const now = opts.now ?? Date.now()
  switch (filter) {
    case 'mine':
      return list.filter((t) => t.assigneeProfileId === opts.viewerId && t.status !== 'done')
    case 'overdue':
      return list.filter((t) => isOverdue(t, now))
    case 'by-contact':
      return opts.contactId ? list.filter((t) => t.contactId === opts.contactId) : []
    case 'by-plan':
      return opts.planId ? list.filter((t) => t.planId === opts.planId) : []
    case 'all':
    default:
      return [...list]
  }
}

/** Sort tasks for display: OPEN first, then snoozed, then done; within a status, soonest due first
 *  (a task with no due date sinks below dated ones); newest-created breaks a remaining tie. Pure and
 *  deterministic (never mutates the input). */
export function sortTasks(tasks: readonly CrmTask[]): CrmTask[] {
  const statusRank: Record<TaskStatus, number> = { doing: 0, open: 0, snoozed: 1, done: 2 }
  return [...(tasks ?? [])].sort((a, b) => {
    const sr = statusRank[a.status] - statusRank[b.status]
    if (sr !== 0) return sr
    const da = a.dueAt ? Date.parse(a.dueAt) : Number.POSITIVE_INFINITY
    const dbb = b.dueAt ? Date.parse(b.dueAt) : Number.POSITIVE_INFINITY
    if (da !== dbb) return da - dbb
    const ca = Date.parse(a.createdAt) || 0
    const cb = Date.parse(b.createdAt) || 0
    return cb - ca
  })
}

/** A small count summary for the Tasks header StatCards. Pure. */
interface TaskCounts {
  open: number
  overdue: number
  snoozed: number
  done: number
}
export function summarizeTasks(tasks: readonly CrmTask[], now: number = Date.now()): TaskCounts {
  const list = tasks ?? []
  return {
    open: list.filter((t) => isOpenTask(t.status)).length,
    overdue: list.filter((t) => isOverdue(t, now)).length,
    snoozed: list.filter((t) => t.status === 'snoozed').length,
    done: list.filter((t) => t.status === 'done').length,
  }
}
