'use server'

import { withFollowUpSource } from '@/lib/crm/follow-up-source'
import { revalidatePath } from 'next/cache'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import {
  assignTaskInPlan,
  buildTaskPlanningPatch,
  deleteTaskInScope,
  retitleTaskInScope,
  setTaskNotesInScope,
  getTaskInPlans,
  getTaskInScope,
  moveTaskDueInScope,
  updateTaskPlanningInScope,
  updateTaskStatusInPlans,
  updateTaskStatusInScope,
  type CrmTask,
  type TaskPlanningPatch,
} from '@/lib/crm/tasks'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { recordPlanActivity } from '@/lib/calendar/plan-activity-store'
import { asDayKey } from '@/lib/calendar/pencil-series'
import { shortDateLabel } from '@/lib/calendar/short-date'
import { getSpacePlan, listPlansSharedWith, listSharedPlanIds } from '@/lib/calendar/plans-store'
import { assigneeChoicesForPlan, listTasksWithShared } from '@/lib/calendar/shared-tasks'
import { assignmentWords, type AssigneeChoice } from '@/lib/calendar/shared-tasks-core'
import { notifyPlanMoment } from '@/lib/calendar/plan-notify'
import { addCollaboratorAssignee } from '@/lib/calendar/plan-members-store'

// THE SPACE TO-DO INBOX, server half (PROG-CAL4 "My tasks").
//
// 🔴 WHY THIS EXISTS AT ALL. PROG-CAL4 named an inbox that merges plan tasks and CRM follow-ups,
// and the row was closed without one. `filterTasks` and `sortTasks` have been in lib/crm/tasks.ts,
// tested, since ADR-628, with exactly ONE caller in the tree: app/(main)/admin/crm/tasks, a
// PLATFORM-STAFF surface. A Space owner had no list of their own to-dos anywhere in the product —
// they could add one from a Plan drawer and never see it again unless they reopened that Plan.
//
// The row's probe measured a todos layer, a due-date adapter, stackDay and a board, and never
// asked whether an owner could SEE their tasks. That is the HYG-108 shape one row later.
//
// GATE. `listTasks` and `updateTaskStatusInScope` reach crm_tasks with the SERVICE-ROLE client, so
// every export here proves the caller may edit THIS Space first and then passes that Space's own
// id as the scope. Same shape as plan-actions.ts, deliberately: one gate, one scope, no third way.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function resolveEditor(slug: string): Promise<{ spaceId: string; profileId: string } | null> {
  if (typeof slug !== 'string') return null
  const caller = await getCallerProfile()
  if (!caller?.id) return null
  const space = await getVisibleSpaceBySlug(slug, caller.id)
  if (!space) return null
  const caps = await getSpaceCapabilities(space, caller.id, { freshMembership: true })
  // Same two-part gate as plan-actions.ts: the editor role AND the `events` function switch, so a
  // Space that switched Events off cannot still write to-dos through this door (calendar suite P2).
  if (!caps.canEditProfile || !spaceFunctionAccess(space, 'events', caps.role)) return null
  return { spaceId: space.id, profileId: caller.id }
}

/** Every to-do under this Space: Plan to-dos and CRM follow-ups alike, one list (owner ruling 3),
 *  plus the to-dos of every Plan another Space shared with this one, marked with the host's name
 *  (LIVE-544), so what a team was handed reaches the people meant to do it. */
export async function listSpaceTasks(slug: string): Promise<CrmTask[]> {
  const editor = await resolveEditor(slug)
  if (!editor) return []
  return listTasksWithShared(editor.spaceId)
}

/** Tick one off. Scoped by space_id, so a task id from another Space matches no row. */
export async function setSpaceTaskDone(
  slug: string,
  taskId: string,
  done: boolean,
): Promise<ActionResult<void>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this Space.')
  if (typeof taskId !== 'string' || !UUID_RE.test(taskId)) return fail('That to-do no longer exists.')
  let moved = await updateTaskStatusInScope(taskId, done ? 'done' : 'open', {
    spaceId: editor.spaceId,
  })
  let task: CrmTask | null = moved ? await getTaskInScope(taskId, editor.spaceId) : null
  if (!moved) {
    // Not this Space's own row. A to-do of a Plan SHARED with this Space may still be ticked
    // (LIVE-544): the scope widens to exactly the accepted shares the session returns.
    const shared = await listSharedPlanIds(editor.spaceId)
    moved = shared.length > 0 && (await updateTaskStatusInPlans(taskId, done ? 'done' : 'open', shared))
    if (moved) task = await getTaskInPlans(taskId, shared)
  }
  if (!moved) return fail('That to-do could not be updated.')
  // A to-do that belongs to a Plan writes the Plan's record (LIVE-543), so the other team learns
  // it was done from the inbox as surely as from the drawer. A CRM follow-up has no Plan and no row.
  if (task?.planId) {
    await recordPlanActivity({
      planId: task.planId,
      actorProfileId: editor.profileId,
      actorSpaceId: editor.spaceId,
      kind: 'todo_done',
      summary: done ? `Ticked off "${task.title}".` : `Put "${task.title}" back on the list.`,
    })
  }
  revalidatePath(`/spaces/${slug}/settings/todos`)
  revalidatePath(`/spaces/${slug}/settings/calendar`)
  revalidatePath(`/spaces/${slug}/calendar`)
  return ok()
}

/**
 * Give a to-do a due day (or take it back to the inbox with `null`): the write behind dragging a to-do
 * onto a day, a time, or back. The same to-do is updated, never copied. The day is stored the way every
 * other due day on a Plan is (noon UTC, so no zone can shift it a day), the row is reached through THIS
 * Space's id only, and a to-do on a Plan another Space shared is not this Space's to move.
 */
export async function moveSpaceTodo(
  slug: string,
  taskId: string,
  day: string | null,
  startMin?: number | null,
): Promise<ActionResult<void>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this Space.')
  if (typeof taskId !== 'string' || !UUID_RE.test(taskId)) return fail('That to-do no longer exists.')
  if (day !== null && asDayKey(day) !== day) return fail('Pick a valid day for that to-do.')
  if (startMin != null && (!Number.isInteger(startMin) || startMin < 0 || startMin > 1439)) return fail('Pick a valid time for that to-do.')
  const task = await getTaskInScope(taskId, editor.spaceId)
  if (!task) return fail('That to-do could not be moved.')
  const moved = await moveTaskDueInScope(taskId, day === null ? null : `${day}T12:00:00.000Z`, editor.spaceId, day === null ? null : startMin)
  if (!moved) return fail('That to-do could not be moved.')
  if (task.planId) {
    await recordPlanActivity({
      planId: task.planId,
      actorProfileId: editor.profileId,
      actorSpaceId: editor.spaceId,
      kind: 'field',
      summary: day === null ? `Took "${task.title}" off the calendar.` : `Moved "${task.title}" to ${shortDateLabel(day)}.`,
    })
  }
  revalidatePath(`/spaces/${slug}/settings/todos`)
  revalidatePath(`/spaces/${slug}/settings/calendar`)
  revalidatePath(`/spaces/${slug}/calendar`)
  return ok()
}

// ── HANDING A TO-DO ACROSS THE SHARE (PROG-CAL7 Together, LIVE-544) ──────────────────────────────

/** The to-do the caller may reach: this Space's own, or one on a Plan shared with this Space. */
async function reachableTask(editor: { spaceId: string }, taskId: string): Promise<CrmTask | null> {
  const own = await getTaskInScope(taskId, editor.spaceId)
  if (own) return own
  const shared = await listSharedPlanIds(editor.spaceId)
  return shared.length > 0 ? getTaskInPlans(taskId, shared) : null
}

/** Whether the caller's Space is this Plan's host or holds an accepted share of it, and the host. */
async function reachablePlanHost(editor: { spaceId: string }, planId: string): Promise<string | null> {
  const own = await getSpacePlan(editor.spaceId, planId)
  if (own) return own.spaceId
  const shared = await listSharedPlanIds(editor.spaceId)
  if (!shared.includes(planId)) return null
  return (await listPlansSharedWith(editor.spaceId)).find((p) => p.id === planId)?.spaceId ?? null
}

/** Everyone a to-do of this Plan may be handed to: both teams by name when the Plan is shared,
 *  this team alone when it is not. Empty for a Plan the caller cannot reach. */
export async function listPlanAssignees(slug: string, planId: string): Promise<ActionResult<AssigneeChoice[]>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this Space.')
  if (typeof planId !== 'string' || !UUID_RE.test(planId)) return fail('That Plan no longer exists.')
  const host = await reachablePlanHost(editor, planId)
  if (!host) return fail('That Plan no longer exists.')
  return ok(await assigneeChoicesForPlan(planId, host))
}

/**
 * Hand a Plan to-do to a person on either team, or to nobody. The caller must edit the host Space
 * or an accepted guest Space of the to-do's Plan (the to-do is re-read inside that scope), and the
 * assignee must be on the list both teams share: never a free profile id from the browser. The
 * write is bound to the proven Plan id, and the Plan's record says who it went to.
 */
export async function assignPlanTodo(slug: string, taskId: string, rawProfileId: unknown): Promise<ActionResult<void>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this Space.')
  if (typeof taskId !== 'string' || !UUID_RE.test(taskId)) return fail('That to-do no longer exists.')
  const task = await reachableTask(editor, taskId)
  if (!task?.planId) return fail('That to-do is not on a Plan.')
  const host = await reachablePlanHost(editor, task.planId)
  if (!host) return fail('That Plan no longer exists.')
  let assignee: string | null = null
  let label: string | null = null
  if (rawProfileId !== null && rawProfileId !== undefined && rawProfileId !== '') {
    if (typeof rawProfileId !== 'string' || !UUID_RE.test(rawProfileId)) return fail('Pick someone from the list.')
    const choice = (await assigneeChoicesForPlan(task.planId, host)).find((c) => c.value === rawProfileId)
    if (!choice) return fail('Pick someone on one of the two teams.')
    assignee = choice.value
    label = choice.label
  }
  // A retry of a completed handoff must not create another notice or history row.
  if (task.assigneeProfileId === assignee) return ok()
  const stamped = await assignTaskInPlan(taskId, assignee, task.planId, task.assigneeProfileId)
  if (!stamped) {
    // Another client may already have made this exact handoff. Only the writer sends notices.
    const current = await reachableTask(editor, taskId)
    if (current?.planId === task.planId && current.assigneeProfileId === assignee) return ok()
    return fail('That to-do could not be handed over. Refresh the plan and try again.')
  }
  await recordPlanActivity({
    planId: task.planId,
    actorProfileId: editor.profileId,
    actorSpaceId: editor.spaceId,
    kind: 'todo_assigned',
    summary: assignmentWords(task.title, label),
  })
  // A Collaborator sees only the projects they are on, so the hand-over puts them on this one.
  if (assignee) await addCollaboratorAssignee(host, task.planId, assignee, editor.profileId)
  // The person it went to hears about it through their own switches (LIVE-545).
  if (assignee) {
    const plan = (await getSpacePlan(host, task.planId)) ?? null
    await notifyPlanMoment({ event: 'plan.assign', taskId, planId: task.planId, planTitle: plan?.title ?? 'a Plan', hostSpaceId: host, actorProfileId: editor.profileId, assigneeProfileId: assignee, todoTitle: task.title })
  }
  revalidatePath(`/spaces/${slug}/settings/todos`)
  revalidatePath(`/spaces/${slug}/settings/calendar`)
  revalidatePath(`/spaces/${slug}/calendar`)
  return ok()
}

// ── PHASE, ESTIMATE AND START TIME (calendar suite pass 2) ───────────────────────────────────────

/**
 * Set a to-do's Before / Day of / After phase, its estimate in minutes, or its start minute of the
 * day. A key left out is left alone and `null` clears it. The caller must edit the Space that owns
 * the to-do, or hold an accepted share of its Plan; the write is bound to exactly that scope, and a
 * value the columns would refuse is told to the person here instead of failing in the database. A
 * to-do on a Plan writes the Plan's record, so the other team sees the change.
 */
export async function setTaskPlanning(slug: string, taskId: string, rawPatch: unknown): Promise<ActionResult<void>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this Space.')
  if (typeof taskId !== 'string' || !UUID_RE.test(taskId)) return fail('That to-do no longer exists.')
  if (!rawPatch || typeof rawPatch !== 'object') return fail('There was nothing to change.')
  // Copy only the three keys this door writes, so nothing else on the object can ride along.
  const raw = rawPatch as Record<string, unknown>
  const input: TaskPlanningPatch = {}
  if ('phase' in raw) input.phase = raw.phase as string | null
  if ('estMinutes' in raw) input.estMinutes = raw.estMinutes as number | null
  if ('startMinute' in raw) input.startMinute = raw.startMinute as number | null
  const patch = buildTaskPlanningPatch(input)
  if (!patch) return fail('That is not a valid phase, estimate or start time.')
  const task = await reachableTask(editor, taskId)
  if (!task) return fail('That to-do no longer exists.')
  const own = task.spaceId === editor.spaceId
  const wrote = await updateTaskPlanningInScope(
    taskId,
    patch,
    own ? { spaceId: editor.spaceId } : { planIds: task.planId ? [task.planId] : [] },
  )
  if (!wrote) return fail('That to-do could not be updated.')
  if (task.planId) {
    await recordPlanActivity({
      planId: task.planId,
      actorProfileId: editor.profileId,
      actorSpaceId: editor.spaceId,
      kind: 'field',
      summary: `Changed the timing or estimate on "${task.title}".`,
    })
  }
  revalidatePath(`/spaces/${slug}/settings/todos`)
  revalidatePath(`/spaces/${slug}/settings/calendar`)
  revalidatePath(`/spaces/${slug}/calendar`)
  return ok()
}

// ── RENAME AND DELETE (calendar suite pass 5, the Details panel) ─────────────────────────────────

const TODO_TITLE_MAX = 200

/** Rename one of this Space's own to-dos. A to-do on a Plan another Space shared is that Space's to rename. */
export async function renameSpaceTodo(slug: string, taskId: string, rawTitle: unknown): Promise<ActionResult<void>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this Space.')
  if (typeof taskId !== 'string' || !UUID_RE.test(taskId)) return fail('That to-do no longer exists.')
  const title = typeof rawTitle === 'string' ? rawTitle.replace(/\s+/g, ' ').trim().slice(0, TODO_TITLE_MAX) : ''
  if (!title) return fail('Give the to-do a title.')
  const task = await getTaskInScope(taskId, editor.spaceId)
  if (!task) return fail('That to-do could not be renamed.')
  if (task.title === title) return ok()
  if (!(await retitleTaskInScope(taskId, title, editor.spaceId))) return fail('That to-do could not be renamed.')
  if (task.planId) {
    await recordPlanActivity({
      planId: task.planId,
      actorProfileId: editor.profileId,
      actorSpaceId: editor.spaceId,
      kind: 'field',
      summary: `Renamed "${task.title}" to "${title}".`,
    })
  }
  revalidatePath(`/spaces/${slug}/settings/todos`)
  revalidatePath(`/spaces/${slug}/settings/calendar`)
  revalidatePath(`/spaces/${slug}/calendar`)
  return ok()
}

const TODO_NOTES_MAX = 4000

/** Write one of this Space's own to-dos' description: the words and links it opens to. Blank clears it. */
export async function describeSpaceTodo(slug: string, taskId: string, rawNotes: unknown): Promise<ActionResult<void>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this Space.')
  if (typeof taskId !== 'string' || !UUID_RE.test(taskId)) return fail('That to-do no longer exists.')
  const description = typeof rawNotes === 'string' ? rawNotes.replace(/\r\n/g, '\n').trim().slice(0, TODO_NOTES_MAX) : ''
  const task = await getTaskInScope(taskId, editor.spaceId)
  if (!task) return fail('That to-do could not be saved.')
  const notes = withFollowUpSource(task.notes, description)
  if ((task.notes ?? '') === notes) return ok()
  if (!(await setTaskNotesInScope(taskId, notes || null, editor.spaceId))) return fail('That to-do could not be saved.')
  if (task.planId) {
    await recordPlanActivity({
      planId: task.planId,
      actorProfileId: editor.profileId,
      actorSpaceId: editor.spaceId,
      kind: 'field',
      summary: `Edited the details of "${task.title}".`,
    })
  }
  revalidatePath(`/spaces/${slug}/settings/todos`)
  revalidatePath(`/spaces/${slug}/settings/calendar`)
  revalidatePath(`/spaces/${slug}/calendar`)
  return ok()
}

/** Delete one of this Space's own to-dos. The Plan's record says what went. */
export async function deleteSpaceTodo(slug: string, taskId: string): Promise<ActionResult<void>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this Space.')
  if (typeof taskId !== 'string' || !UUID_RE.test(taskId)) return fail('That to-do no longer exists.')
  const task = await getTaskInScope(taskId, editor.spaceId)
  if (!task) return fail('That to-do could not be deleted.')
  if (!(await deleteTaskInScope(taskId, editor.spaceId))) return fail('That to-do could not be deleted.')
  if (task.planId) {
    await recordPlanActivity({
      planId: task.planId,
      actorProfileId: editor.profileId,
      actorSpaceId: editor.spaceId,
      kind: 'field',
      summary: `Deleted the to-do "${task.title}".`,
    })
  }
  revalidatePath(`/spaces/${slug}/settings/todos`)
  revalidatePath(`/spaces/${slug}/settings/calendar`)
  revalidatePath(`/spaces/${slug}/calendar`)
  return ok()
}
