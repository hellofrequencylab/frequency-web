// CRM TASKS — the operator follow-up queue behind the Resonance CRM Tasks module (ADR-628,
// docs/DECISIONS.md). One append point + one read for the staff "call this person back Thursday"
// to-do list, over the `crm_tasks` table. This is the OPERATOR's work queue; it is NOT the
// member-facing crew_tasks volunteer assignment (docs/NAMING.md "Task"), and never touches the crew
// economy.
//
// SHAPE (mirrors lib/crm/interactions.ts): the PURE builders + filters (`buildTaskInsert`,
// `filterTasks`, `sortTasks`, `isOverdue`) have no Supabase/Next imports, so they are unit-testable
// in isolation. The IO (`createTask` / `updateTaskStatus` / `listTasks`) reaches the table through the
// untyped admin client (the table is not in the generated DB types yet, ADR-246).
//
// authz-delegated: crm_tasks is a service-role, staff-scoped table (RLS on, no client policy). Every
// write is STAMPED with the staff caller the calling action already authorized; the gate lives at the
// call site (the staff-gated Studio surface), exactly like lib/crm/interactions.ts.

import { createHash, randomUUID } from 'node:crypto'
import { createAdminClient } from '@/lib/supabase/admin'

// ── The pure half lives in ./tasks-core (LIVE-037): a client component importing `filterTasks`
//    from here would pull the service-role client below into the browser graph. Re-exported so
//    every server caller is unchanged.
export * from './tasks-core'
import {
  OPEN_TASK_STATUSES,
  TASK_STATUSES,
  buildTaskInsert,
  normalizeEstMinutes,
  normalizePhase,
  normalizePriority,
  normalizeStartMinute,
  type CrmTask,
  type CreateTaskInput,
  type TaskInsert,
  type TaskStatus,
} from './tasks-core'

// ── IO: the untyped admin-client seam (crm_tasks is not in generated types yet, ADR-246) ──────────

type TaskRow = {
  id: string
  space_id: string | null
  contact_id: string | null
  assignee_profile_id: string | null
  title: string
  notes: string | null
  due_at: string | null
  status: string
  created_by: string | null
  created_at: string
  updated_at: string
  plan_id: string | null
  deal_id?: string | null
  due_offset_days: number | null
  phase?: string | null
  est_minutes?: number | null
  start_minute?: number | null
  priority?: string | null
  labels?: string[] | null
}

const ROW_COLS =
  'id, space_id, contact_id, assignee_profile_id, title, notes, due_at, status, created_by, created_at, updated_at, plan_id, deal_id, due_offset_days, phase, est_minutes, start_minute, priority, labels'

/** The untyped query-builder shape listTasks chains over (crm_tasks is not in generated types yet). */
interface TaskQuery {
  eq: (col: string, val: string) => TaskQuery
  in: (col: string, vals: readonly string[]) => TaskQuery
  order: (col: string, opts: { ascending: boolean }) => TaskQuery
  range: (from: number, to: number) => Promise<{ data: TaskRow[] | null; error: unknown }>
  limit: (n: number) => Promise<{ data: TaskRow[] | null; error: unknown }>
}

const UNFINISHED = TASK_STATUSES.filter(s => s !== 'done')
const TASK_PAGE = 500
/** Far past any real list; it stops a loop, it does not trim one. */
const MAX_TASK_PAGES = 40

/** A list with no status asked for: every unfinished to-do, then the newest finished ones up to `limit` in
 *  all. One newest-first read of both let finished work push unfinished work off the end of a busy Space's
 *  list. Returned newest first, each to-do once. `scoped` makes a fresh query with the caller's own filters. */
async function readUnfinishedFirst(scoped: () => TaskQuery, limit: number): Promise<CrmTask[]> {
  const byId = new Map<string, TaskRow>()
  for (let page = 0; page < MAX_TASK_PAGES; page++) {
    const { data, error } = await scoped().in('status', UNFINISHED).order('created_at', { ascending: false }).order('id', { ascending: false })
      .range(page * TASK_PAGE, (page + 1) * TASK_PAGE - 1)
    if (error || !data) return []
    for (const row of data) byId.set(row.id, row)
    if (data.length < TASK_PAGE) break
  }
  const room = limit - byId.size
  if (room > 0) {
    const { data, error } = await scoped().eq('status', 'done').order('created_at', { ascending: false }).limit(room)
    if (error || !data) return []
    for (const row of data) byId.set(row.id, row)
  }
  return [...byId.values()].sort((a, b) => b.created_at.localeCompare(a.created_at)).map(mapTaskRow)
}

/** Map a raw row to a typed CrmTask, fail-closed: an unknown status falls back to 'open' so a future
 *  value the build doesn't know never surfaces mislabeled. */
export function mapTaskRow(r: TaskRow): CrmTask {
  const status = TASK_STATUSES.includes(r.status as TaskStatus) ? (r.status as TaskStatus) : 'open'
  return {
    id: r.id,
    spaceId: r.space_id,
    contactId: r.contact_id,
    assigneeProfileId: r.assignee_profile_id,
    title: r.title,
    notes: r.notes,
    dueAt: r.due_at,
    status,
    createdBy: r.created_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    planId: r.plan_id,
    dealId: r.deal_id ?? null,
    dueOffsetDays: r.due_offset_days,
    phase: normalizePhase(r.phase),
    estMinutes: normalizeEstMinutes(r.est_minutes),
    startMinute: normalizeStartMinute(r.start_minute),
    priority: normalizePriority(r.priority),
    labels: Array.isArray(r.labels) ? r.labels.filter((l): l is string => typeof l === 'string') : [],
  }
}

/**
 * Create one task. Returns the new task id, or null on an invalid input or a write error (FAIL-SAFE).
 * The write is stamped with the space/creator the caller (a staff-gated action) already authorized.
 *
 * `once` is for a person adding by hand: a double tap, or a retry after the reply was lost, answers with the
 * to-do already saved (`repeated`). Its id is made from its content and the minute, so two requests landing
 * together meet on the primary key and only one row is written.
 */
export async function createTask(input: CreateTaskInput, spaceId?: string | null): Promise<{ id: string; repeated?: true } | null> {
  const row = buildTaskInsert(input, spaceId)
  if (!row) return null
  if (input.once) return createTaskOnce(row)
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => {
        insert: (rows: TaskInsert[]) => {
          select: (c: string) => { maybeSingle: () => Promise<{ data: TaskRow | null; error: unknown }> }
        }
      }
    }
    const { data, error } = await db.from('crm_tasks').insert([row]).select(ROW_COLS).maybeSingle()
    if (error || !data) return null
    return { id: data.id }
  } catch {
    return null
  }
}

/** How long the same to-do from the same person counts as a retry: this window and the one before it. */
const ONCE_WINDOW_MS = 60_000

/** The id one to-do gets inside one window. Pure. */
function onceTaskId(row: TaskInsert, window: number): string {
  const h = createHash('sha256').update(JSON.stringify([row, window])).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`
}

async function createTaskOnce(row: TaskInsert): Promise<{ id: string; repeated?: true } | null> {
  const window = Math.floor(Date.now() / ONCE_WINDOW_MS)
  const id = onceTaskId(row, window)
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => {
        select: (c: string) => { in: (c: string, v: string[]) => Promise<{ data: { id: string; status: string }[] | null; error: unknown }> }
        insert: (rows: (TaskInsert & { id: string })[]) => {
          select: (c: string) => { maybeSingle: () => Promise<{ data: { id: string } | null; error: { code?: string } | null }> }
        }
      }
    }
    const saved = async () => (await db.from('crm_tasks').select('id, status').in('id', [id, onceTaskId(row, window - 1)])).data ?? []
    const write = (as: string) => db.from('crm_tasks').insert([{ ...row, id: as }]).select('id').maybeSingle()
    const before = await saved()
    const open = before.find((t) => t.status !== 'done')
    if (open) return { id: open.id, repeated: true }
    // Finished and added again: that is a new to-do.
    const { data, error } = await write(before.length > 0 ? randomUUID() : id)
    if (data) return { id: data.id }
    // Either another request won, or this write landed and its reply was lost. Read before saying it failed.
    if (error && error.code !== '23505') return null
    return (await saved()).some((t) => t.id === id) ? { id, repeated: true } : null
  } catch {
    return null
  }
}

/** The column patch one status move writes. Pure, so the shape is testable without a client:
 *  an unknown status or an unparseable `dueAt` yields null / no due column rather than a write. */
export function taskStatusPatch(
  status: TaskStatus,
  opts: { dueAt?: string | null; now?: number } = {},
): Record<string, unknown> | null {
  if (!TASK_STATUSES.includes(status)) return null
  const stamp = new Date(opts.now ?? Date.now()).toISOString()
  // A done to-do carries its completion stamp, and one moved back to open, doing or snoozed loses it
  // (LIVE-4650): readers such as project-deals.ts count `completed_at !== null` as done, so a tick that
  // wrote only `status` left the to-do open there.
  const patch: Record<string, unknown> = { status, updated_at: stamp, completed_at: status === 'done' ? stamp : null }
  if (typeof opts.dueAt === 'string' && !Number.isNaN(Date.parse(opts.dueAt))) {
    patch.due_at = new Date(opts.dueAt).toISOString()
  }
  return patch
}

/**
 * Move a task to a new status (open / done / snoozed). Returns true on success. FAIL-SAFE: false on an
 * unknown status or a write error. `updated_at` is bumped so the board reorders. When snoozing, a
 * caller may pass `dueAt` to push the follow-up out; omit it to leave the due date unchanged.
 */
export async function updateTaskStatus(
  taskId: string,
  status: TaskStatus,
  opts: { dueAt?: string | null } = {},
): Promise<boolean> {
  const id = typeof taskId === 'string' ? taskId.trim() : ''
  const patch = taskStatusPatch(status, opts)
  if (!id || !patch) return false
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => {
        update: (p: Record<string, unknown>) => { eq: (c: string, v: string) => Promise<{ error: unknown }> }
      }
    }
    const { error } = await db.from('crm_tasks').update(patch).eq('id', id)
    return !error
  } catch {
    return false
  }
}

/** The untyped update-builder shape the scoped writer chains over. */
interface ScopedUpdateQuery {
  is: (col: string, val: null) => ScopedUpdateQuery
  eq: (col: string, val: string) => ScopedUpdateQuery
  in: (col: string, vals: readonly string[]) => ScopedUpdateQuery
  select: (cols: string) => PromiseLike<{ data: { id: string }[] | null; error: unknown }>
}

/**
 * Move ONE task to a new status INSIDE a scope the caller has already been authorized for.
 *
 * WHY A SECOND WRITER. `updateTaskStatus` takes a bare id, which is right for the platform-staff
 * Tasks board (one admin, one root Space) and wrong for a Space owner: the id arrives from that
 * owner’s browser, and crm_tasks is reached through the service-role client, so an id belonging to
 * ANOTHER Space would be moved with no complaint. Here the `id` predicate is joined by `space_id`
 * (and `plan_id`, when the caller is working inside one Plan), and the write must MATCH A ROW to
 * count — a foreign id changes nothing and the caller gets `false` instead of a silent success.
 */
export async function updateTaskStatusInScope(
  taskId: string,
  status: TaskStatus,
  scope: { spaceId: string; planId?: string | null },
): Promise<boolean> {
  const id = typeof taskId === 'string' ? taskId.trim() : ''
  const spaceId = typeof scope?.spaceId === 'string' ? scope.spaceId.trim() : ''
  const patch = taskStatusPatch(status)
  if (!id || !spaceId || !patch) return false
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => { update: (p: Record<string, unknown>) => ScopedUpdateQuery }
    }
    let q = db.from('crm_tasks').update(patch).eq('id', id).eq('space_id', spaceId)
    if (typeof scope.planId === 'string' && scope.planId.trim().length) {
      q = q.eq('plan_id', scope.planId.trim())
    }
    const { data, error } = await q.select('id')
    return !error && !!data?.length
  } catch {
    return false
  }
}

/** The column patch one re-anchor writes. Pure: an unparseable instant yields null, never a write. */
export function taskDuePatch(dueAt: string, now?: number): Record<string, unknown> | null {
  if (typeof dueAt !== 'string' || Number.isNaN(Date.parse(dueAt))) return null
  return {
    due_at: new Date(dueAt).toISOString(),
    updated_at: new Date(now ?? Date.now()).toISOString(),
  }
}

/**
 * Re-anchor a batch of to-dos INSIDE one Space and one Plan: the write half of relative scheduling.
 *
 * SCOPED FOR THE SAME REASON `updateTaskStatusInScope` IS. crm_tasks is reached through the
 * service-role client, so an id that arrived from a browser is not evidence of anything. Every
 * statement here carries `space_id` AND `plan_id` beside the row id, so a to-do belonging to another
 * Space matches nothing and is counted as a miss rather than moved.
 *
 * Returns how many rows actually moved. A partial failure is reported as a smaller number, never as
 * a clean success — the caller surfaces the shortfall instead of a date silently staying put.
 */
export async function reanchorTaskDuesInScope(
  moves: readonly { id: string; dueAt: string }[],
  scope: { spaceId: string; planId: string },
): Promise<number> {
  const spaceId = typeof scope?.spaceId === 'string' ? scope.spaceId.trim() : ''
  const planId = typeof scope?.planId === 'string' ? scope.planId.trim() : ''
  if (!spaceId || !planId || !moves?.length) return 0
  let moved = 0
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => { update: (p: Record<string, unknown>) => ScopedUpdateQuery }
    }
    for (const m of moves) {
      const id = typeof m?.id === 'string' ? m.id.trim() : ''
      const patch = id ? taskDuePatch(m.dueAt) : null
      if (!patch) continue
      const { data, error } = await db
        .from('crm_tasks')
        .update(patch)
        .eq('id', id)
        .eq('space_id', spaceId)
        .eq('plan_id', planId)
        .select('id')
      if (!error && data?.length) moved += 1
    }
  } catch {
    return moved
  }
  return moved
}

/**
 * Move ONE to-do's due day INSIDE a Space the caller has already been authorized for (the calendar's
 * drag). `dueAt` null puts it back in the inbox. Scoped by `space_id` beside the row id, so an id from
 * another Space matches nothing and comes back false rather than moving. FAIL-SAFE: false on any error.
 */
export async function moveTaskDueInScope(
  taskId: string,
  dueAt: string | null,
  spaceId: string,
  startMinute?: number | null,
): Promise<boolean> {
  const id = typeof taskId === 'string' ? taskId.trim() : ''
  const space = typeof spaceId === 'string' ? spaceId.trim() : ''
  if (!id || !space) return false
  const base = dueAt === null ? { due_at: null, updated_at: new Date().toISOString() } : taskDuePatch(dueAt)
  if (!base) return false
  // A to-do taken off the calendar loses its time; `undefined` leaves the time as it was.
  const patch = dueAt === null ? { ...base, start_minute: null } : startMinute === undefined ? base : { ...base, start_minute: normalizeStartMinute(startMinute) }
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => { update: (p: Record<string, unknown>) => ScopedUpdateQuery }
    }
    const { data, error } = await db.from('crm_tasks').update(patch).eq('id', id).eq('space_id', space).select('id')
    return !error && !!data?.length
  } catch {
    return false
  }
}

/**
 * Rename ONE task inside a Space (the Details panel's title field). Scoped by `space_id` beside the
 * row id like every writer here, so an id from another Space matches nothing and comes back false.
 * The caller trims and bounds the title. FAIL-SAFE: false on any error.
 */
export async function retitleTaskInScope(taskId: string, title: string, spaceId: string): Promise<boolean> {
  const id = typeof taskId === 'string' ? taskId.trim() : ''
  const space = typeof spaceId === 'string' ? spaceId.trim() : ''
  if (!id || !space || !title) return false
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => { update: (p: Record<string, unknown>) => ScopedUpdateQuery }
    }
    const { data, error } = await db
      .from('crm_tasks')
      .update({ title, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('space_id', space)
      .select('id')
    return !error && !!data?.length
  } catch {
    return false
  }
}

/** Set ONE task's notes (its description and links) inside a Space; null clears them. Same scope rule
 *  as `retitleTaskInScope`. */
export async function setTaskNotesInScope(taskId: string, notes: string | null, spaceId: string): Promise<boolean> {
  const id = typeof taskId === 'string' ? taskId.trim() : ''
  const space = typeof spaceId === 'string' ? spaceId.trim() : ''
  if (!id || !space) return false
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => { update: (p: Record<string, unknown>) => ScopedUpdateQuery }
    }
    const { data, error } = await db
      .from('crm_tasks')
      .update({ notes, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('space_id', space)
      .select('id')
    return !error && !!data?.length
  } catch {
    return false
  }
}

/** Set ONE task's labels inside a Space; an empty list clears them. Same scope rule as
 *  `setTaskNotesInScope`. The caller passes labels already cleaned (lib/work-views/labels.ts). */
export async function setTaskLabelsInScope(taskId: string, labels: string[], spaceId: string): Promise<boolean> {
  const id = typeof taskId === 'string' ? taskId.trim() : ''
  const space = typeof spaceId === 'string' ? spaceId.trim() : ''
  if (!id || !space) return false
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => { update: (p: Record<string, unknown>) => ScopedUpdateQuery }
    }
    const { data, error } = await db
      .from('crm_tasks')
      .update({ labels, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('space_id', space)
      .select('id')
    return !error && !!data?.length
  } catch {
    return false
  }
}

/** Delete ONE task inside a Space (the Details panel's Delete). Same scope rule as `retitleTaskInScope`. */
export async function deleteTaskInScope(taskId: string, spaceId: string): Promise<boolean> {
  const id = typeof taskId === 'string' ? taskId.trim() : ''
  const space = typeof spaceId === 'string' ? spaceId.trim() : ''
  if (!id || !space) return false
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => { delete: () => ScopedUpdateQuery }
    }
    const { data, error } = await db.from('crm_tasks').delete().eq('id', id).eq('space_id', space).select('id')
    return !error && !!data?.length
  } catch {
    return false
  }
}

/** Filters for a task read. A Studio read scopes by `spaceId`; a per-contact read adds `contactId`. */
/**
 * One task, by id, INSIDE a Space: the read behind a Plan-record write (LIVE-543), so an inbox tick
 * can name the to-do and its Plan. Scoped by space_id like every other read here; a task id from
 * another Space matches no row. FAIL-SAFE (null on any error).
 */
export async function getTaskInScope(taskId: string, spaceId: string): Promise<CrmTask | null> {
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => { select: (c: string) => TaskQuery }
    }
    const { data, error } = await db.from('crm_tasks').select(ROW_COLS).eq('id', taskId).eq('space_id', spaceId).limit(1)
    if (error || !data?.[0]) return null
    return mapTaskRow(data[0])
  } catch {
    return null
  }
}

// ── ACROSS THE SHARE (PROG-CAL7 Together, LIVE-544) ─────────────────────────────────────────────
//
// A to-do belongs to its Plan's host Space (`space_id`), and a Plan can be shared with a guest
// Space through an ACCEPTED share. The guest reaches those to-dos by PLAN id, never by Space id,
// and every helper below binds its read or write to the plan ids the caller proved (the accepted
// shares of its own Space, read on the session in lib/calendar/plans-store.ts), so an id from the
// browser matches no row outside that set. Same authz delegation as the Space-scoped helpers.

/** The to-dos of the given Plans, newest first: every unfinished one, and finished ones up to `limit` in all.
 *  Empty when no Plan is named. */
export async function listTasksInPlans(planIds: readonly string[], limit = 500): Promise<CrmTask[]> {
  const ids = [...new Set(planIds.filter(Boolean))]
  if (ids.length === 0) return []
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => { select: (c: string) => TaskQuery }
    }
    return await readUnfinishedFirst(() => db.from('crm_tasks').select(ROW_COLS).in('plan_id', ids), Math.min(Math.max(limit, 1), 500))
  } catch {
    return []
  }
}

/**
 * One person's open to-dos across a set of Spaces, for "My work across Spaces". Service-role read,
 * FAIL-SAFE to []. The caller passes the signed-in person's own id and only Spaces they hold a seat in,
 * and still owes the project check: a to-do on a project shows only if that project reads on their session.
 */
export async function listOpenTasksAssignedTo(profileId: string, spaceIds: readonly string[], limit = 500): Promise<CrmTask[]> {
  const ids = [...new Set(spaceIds.filter(Boolean))]
  if (!profileId || ids.length === 0) return []
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => { select: (c: string) => TaskQuery }
    }
    const { data, error } = await db
      .from('crm_tasks')
      .select(ROW_COLS)
      .eq('assignee_profile_id', profileId)
      .in('space_id', ids)
      .in('status', OPEN_TASK_STATUSES)
      .order('created_at', { ascending: false })
      .limit(Math.min(Math.max(limit, 1), 500))
    if (error || !data) return []
    return data.map(mapTaskRow)
  } catch {
    return []
  }
}

/** One task, by id, on one of the given Plans. Null outside that set. */
export async function getTaskInPlans(taskId: string, planIds: readonly string[]): Promise<CrmTask | null> {
  const ids = [...new Set(planIds.filter(Boolean))]
  if (!taskId || ids.length === 0) return null
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => { select: (c: string) => TaskQuery }
    }
    const { data, error } = await db.from('crm_tasks').select(ROW_COLS).eq('id', taskId).in('plan_id', ids).limit(1)
    if (error || !data?.[0]) return null
    return mapTaskRow(data[0])
  } catch {
    return null
  }
}

/** Move one task to a status INSIDE the given Plans: the guest's completion door. */
export async function updateTaskStatusInPlans(taskId: string, status: TaskStatus, planIds: readonly string[]): Promise<boolean> {
  const id = typeof taskId === 'string' ? taskId.trim() : ''
  const ids = [...new Set(planIds.filter(Boolean))]
  const patch = taskStatusPatch(status)
  if (!id || ids.length === 0 || !patch) return false
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => { update: (p: Record<string, unknown>) => ScopedUpdateQuery }
    }
    const { data, error } = await db.from('crm_tasks').update(patch).eq('id', id).in('plan_id', ids).select('id')
    return !error && !!data?.length
  } catch {
    return false
  }
}

/** Hand one task of one Plan to a person, or to nobody (null). The Plan id is the scope the caller
 *  proved (its own Plan, or an accepted share); the assignee was checked against both teams. */
export async function assignTaskInPlan(
  taskId: string,
  assigneeProfileId: string | null,
  planId: string,
  previous: string | null,
): Promise<boolean> {
  const id = typeof taskId === 'string' ? taskId.trim() : ''
  const plan = typeof planId === 'string' ? planId.trim() : ''
  if (!id || !plan) return false
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => { update: (p: Record<string, unknown>) => ScopedUpdateQuery }
    }
    const write = db
      .from('crm_tasks')
      .update({ assignee_profile_id: assigneeProfileId, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('plan_id', plan)
    // Compare the original assignment atomically so competing changes cannot both notify.
    const guarded = previous === null
      ? write.is('assignee_profile_id', null)
      : write.eq('assignee_profile_id', previous)
    const { data, error } = await guarded.select('id')
    return !error && !!data?.length
  } catch {
    return false
  }
}

/**
 * Write the planning fields (phase, estimate, start time) of ONE to-do INSIDE a scope the caller has
 * already been authorized for: the Space that owns it, or the Plans an accepted share reaches. Same
 * reason as `updateTaskStatusInScope`: crm_tasks is reached through the service role, so the id from
 * a browser matches a row only when `space_id` (or `plan_id`) matches too. `patch` comes from
 * `buildTaskPlanningPatch`; a null patch writes nothing. True only when a row matched.
 */
export async function updateTaskPlanningInScope(
  taskId: string,
  patch: Record<string, unknown> | null,
  scope: { spaceId: string } | { planIds: readonly string[] },
): Promise<boolean> {
  const id = typeof taskId === 'string' ? taskId.trim() : ''
  if (!id || !patch) return false
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => { update: (p: Record<string, unknown>) => ScopedUpdateQuery }
    }
    let q = db.from('crm_tasks').update(patch).eq('id', id)
    if ('spaceId' in scope) {
      const spaceId = typeof scope.spaceId === 'string' ? scope.spaceId.trim() : ''
      if (!spaceId) return false
      q = q.eq('space_id', spaceId)
    } else {
      const ids = [...new Set(scope.planIds.filter(Boolean))]
      if (ids.length === 0) return false
      q = q.in('plan_id', ids)
    }
    const { data, error } = await q.select('id')
    return !error && !!data?.length
  } catch {
    return false
  }
}

interface ListTasksFilter {
  spaceId?: string | null
  contactId?: string | null
  planId?: string | null
  /** Only tasks in this status. Filtered in the query, so `limit` counts matching tasks, not all of them. */
  status?: TaskStatus
  limit?: number
}

/**
 * Read a slice of tasks for a scope, newest-created first (the caller re-sorts for display via
 * sortTasks). With no status asked for, every unfinished task comes back and `limit` only trims finished ones. Service-role read, FAIL-SAFE (empty array on any error). The caller is responsible for
 * having authorized the scope it asks for (the staff-gated Studio surface).
 */
export async function listTasks(filter: ListTasksFilter = {}): Promise<CrmTask[]> {
  const limit = Math.min(Math.max(filter.limit ?? 200, 1), 500)
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => { select: (c: string) => TaskQuery }
    }
    const scoped = () => {
      let q = db.from('crm_tasks').select(ROW_COLS)
      if (filter.spaceId) q = q.eq('space_id', filter.spaceId)
      if (filter.contactId) q = q.eq('contact_id', filter.contactId)
      if (filter.planId) q = q.eq('plan_id', filter.planId)
      return q
    }
    let q = scoped()
    // 'open' means still to do, so it brings Doing with it (OPEN_TASK_STATUSES).
    if (filter.status === 'open') q = q.in('status', OPEN_TASK_STATUSES)
    else if (filter.status) q = q.eq('status', filter.status)
    else return await readUnfinishedFirst(scoped, limit)
    const { data, error } = await q.order('created_at', { ascending: false }).limit(limit)
    if (error || !data) return []
    return data.map(mapTaskRow)
  } catch {
    return []
  }
}

// ── FROM A MIND MAP (migration 20270403030000, mindmap_task_handoffs) ───────────────────────────
//
// A member sends one branch of a saved map as a to-do. The to-do is an ordinary crm_tasks row; the
// receipt beside it holds the hand-off key, so the same branch sent twice is one to-do. Authority
// (a Team seat with Calendar access on an active Space) is re-read by the caller,
// lib/calendar/mindmap-tasks.ts, before any helper here runs: same authz delegation as above.

type HandoffRpc = {
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>
}
interface MindmapHandoffRow {
  key: string
  taskId: string
  spaceId: string
  profileId: string | null
  sourceRef: string | null
  detachedAt: string | null
}
type HandoffDbRow = { handoff_key: string; task_id: string; space_id: string; profile_id: string | null; source_ref: string | null; detached_at: string | null }
const HANDOFF_COLS = 'handoff_key, task_id, space_id, profile_id, source_ref, detached_at'
const mapHandoff = (r: HandoffDbRow): MindmapHandoffRow => ({
  key: r.handoff_key, taskId: r.task_id, spaceId: r.space_id, profileId: r.profile_id, sourceRef: r.source_ref, detachedAt: r.detached_at,
})
/** PostgREST and Postgres codes that mean "the hand-off migration is not applied here". */
const HANDOFF_ABSENT = new Set(['PGRST202', '42883', '42P01', 'PGRST205'])

/**
 * Create the to-do for a hand-off key in one Space, or get back the one that key already made.
 * 'absent' means the table or function is not installed, so nothing can be created yet; 'refused'
 * means the key belongs to another member; 'failed' is any other error. Never throws.
 */
export async function receiveMindmapTaskRow(input: {
  key: string; profileId: string; spaceId: string; title: string; sourceRef: string
}): Promise<{ status: 'created' | 'duplicate'; taskId: string } | { status: 'absent' | 'refused' | 'failed' }> {
  try {
    const db = createAdminClient() as unknown as HandoffRpc
    const { data, error } = await db.rpc('receive_mindmap_task', {
      p_key: input.key, p_profile: input.profileId, p_space: input.spaceId, p_title: input.title, p_ref: input.sourceRef,
    })
    if (error) return { status: HANDOFF_ABSENT.has(error.code ?? '') ? 'absent' : error.code === '42501' ? 'refused' : 'failed' }
    const row = data as { task_id?: unknown; created?: unknown } | null
    if (!row || typeof row.task_id !== 'string' || !row.task_id) return { status: 'failed' }
    return { status: row.created === true ? 'created' : 'duplicate', taskId: row.task_id }
  } catch {
    return { status: 'failed' }
  }
}

async function readHandoff(col: 'handoff_key' | 'task_id', value: string): Promise<MindmapHandoffRow | null | 'failed'> {
  if (!value) return null
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => { select: (c: string) => { eq: (c: string, v: string) => { maybeSingle: () => Promise<{ data: HandoffDbRow | null; error: unknown }> } } }
    }
    const { data, error } = await db.from('mindmap_task_handoffs').select(HANDOFF_COLS).eq(col, value).maybeSingle()
    if (error) return 'failed'
    return data ? mapHandoff(data) : null
  } catch {
    return 'failed'
  }
}

/** The receipt for a hand-off key: null when none exists, 'failed' when it could not be read. */
export const getMindmapHandoff = (key: string) => readHandoff('handoff_key', key)
/** The receipt beside one to-do, if that to-do came from a mind map. */
export const getMindmapHandoffForTask = (taskId: string) => readHandoff('task_id', taskId)

/** The sender takes back a to-do they sent, while it is still open. Never throws. */
export async function removeMindmapTaskRow(key: string, profileId: string): Promise<'removed' | 'kept' | 'missing' | 'failed'> {
  try {
    const db = createAdminClient() as unknown as HandoffRpc
    const { data, error } = await db.rpc('remove_mindmap_task', { p_key: key, p_profile: profileId })
    if (error) return 'failed'
    return data === 'removed' || data === 'kept' || data === 'missing' ? data : 'failed'
  } catch {
    return 'failed'
  }
}
