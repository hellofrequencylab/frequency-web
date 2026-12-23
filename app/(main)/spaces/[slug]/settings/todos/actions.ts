'use server'

import { revalidatePath } from 'next/cache'
import { getCallerProfile } from '@/lib/auth'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { addCollaboratorAssignee } from '@/lib/calendar/plan-members-store'
import { recordPlanActivity } from '@/lib/calendar/plan-activity-store'
import { getSpacePlan, listSharedPlanIds } from '@/lib/calendar/plans-store'
import { dayKeyIn } from '@/lib/calendar/day-grid-nav'
import { createTask, getTaskInPlans, getTaskInScope, setTaskLabelsInScope, updateTaskStatusInPlans, updateTaskStatusInScope } from '@/lib/crm/tasks'
import { getSpaceTeam } from '@/lib/spaces/content-data'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { mayChangeTodo, workSeat, type WorkSeat } from '@/lib/spaces/work-seat'
import { cleanLabels } from '@/lib/work-views/labels'
import { readQuickAdd } from '@/lib/work-views/quick-add'
import { TODO_STATUS_LABELS } from '@/lib/work-views/todo-view'

// THE TO-DOS SCREEN, server half (Projects redesign build brief, step 2).
//
// GATE. crm_tasks is reached through the service-role client, so each door here proves the caller edits
// THIS Space (the editor role and the `events` function, the same two-part gate as the calendar's
// task-actions.ts) and then passes that Space's own id as the scope. A to-do on a project is written
// only after the project is read on the caller's SESSION (getSpacePlan), so a project the caller cannot
// read takes no to-do from them.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function resolveEditor(slug: string) {
  if (typeof slug !== 'string') return null
  const caller = await getCallerProfile()
  if (!caller?.id) return null
  const space = await getVisibleSpaceBySlug(slug, caller.id)
  if (!space) return null
  const caps = await getSpaceCapabilities(space, caller.id, { freshMembership: true })
  if (!caps.canEditProfile || !spaceFunctionAccess(space, 'events', caps.role)) return null
  return { spaceId: space.id, profileId: caller.id, timeZone: space.timeZone }
}

/** The team, or a Collaborator (build brief step 6): the two doors below a Collaborator may use, adding a
 *  to-do to a project they are on and moving their own to-do, ask this instead of resolveEditor. A
 *  Collaborator passes the `events` function at the team's level, since their seat sits under its role. */
async function resolveWorker(slug: string): Promise<{ spaceId: string; profileId: string; timeZone: string | null; seat: WorkSeat } | null> {
  if (typeof slug !== 'string') return null
  const caller = await getCallerProfile()
  if (!caller?.id) return null
  const space = await getVisibleSpaceBySlug(slug, caller.id)
  if (!space) return null
  const caps = await getSpaceCapabilities(space, caller.id, { freshMembership: true })
  const seat = workSeat(caps)
  if (!seat || !spaceFunctionAccess(space, 'events', seat === 'collaborator' ? 'admin' : caps.role)) return null
  return { spaceId: space.id, profileId: caller.id, timeZone: space.timeZone, seat }
}

function revalidate(slug: string) {
  revalidatePath(`/spaces/${slug}/settings/todos`)
  revalidatePath(`/spaces/${slug}/settings/plans`)
  revalidatePath(`/spaces/${slug}/settings/calendar`)
}

/**
 * QUICK ADD. One line such as "Call venue @emily fri" becomes a to-do. The line is read AGAIN here, with
 * the Space's own team, so the person, the day and the priority are never a browser's word: the screen
 * shows what it understood, and this is the same reader deciding what is saved.
 */
export async function quickAddTodo(slug: string, rawText: unknown, rawPlanId?: unknown): Promise<ActionResult<{ id: string }>> {
  const editor = await resolveWorker(slug)
  if (!editor) return fail('You do not have access to this Space.')
  if (typeof rawText !== 'string' || !rawText.trim()) return fail('Write what needs doing first.')
  let planId: string | null = null
  if (rawPlanId !== null && rawPlanId !== undefined && rawPlanId !== '') {
    if (typeof rawPlanId !== 'string' || !UUID_RE.test(rawPlanId)) return fail('That project no longer exists.')
    if (!(await getSpacePlan(editor.spaceId, rawPlanId))) return fail('That project no longer exists.')
    planId = rawPlanId
  }
  // A Collaborator adds to the projects they are on (the session read above is that check), and to
  // their own name: handing work to someone else puts that person on the project, which is the team's call.
  const collaborator = editor.seat === 'collaborator'
  if (collaborator && !planId) return fail('Pick one of your projects for this to-do.')
  const team = (await getSpaceTeam(editor.spaceId)).filter((m) => !collaborator || m.profileId === editor.profileId)
  const read = readQuickAdd(rawText.slice(0, 300), team.map((m) => ({ id: m.profileId, name: m.name, handle: m.handle })), dayKeyIn(editor.timeZone, new Date()))
  if (!read.title) return fail('Write what needs doing first.')
  const created = await createTask(
    {
      createdBy: editor.profileId,
      title: read.title,
      assigneeProfileId: read.assignee?.id ?? editor.profileId,
      dueAt: read.dueDay ? `${read.dueDay}T12:00:00.000Z` : null,
      priority: read.priority,
      planId,
      once: true,
    },
    editor.spaceId,
  )
  if (!created) return fail('That to-do could not be saved.')
  if (planId && !created.repeated) {
    if (read.assignee) await addCollaboratorAssignee(editor.spaceId, planId, read.assignee.id, editor.profileId)
    await recordPlanActivity({ planId, actorProfileId: editor.profileId, actorSpaceId: editor.spaceId, kind: 'todo_added', summary: `Added the to-do "${read.title}".` })
  }
  revalidate(slug)
  return ok({ id: created.id })
}

/** Move a to-do between To do, Doing and Done. Scoped to this Space, or to a project shared with it. */
export async function setTodoStatus(slug: string, taskId: string, rawStatus: unknown): Promise<ActionResult<void>> {
  const editor = await resolveWorker(slug)
  if (!editor) return fail('You do not have access to this Space.')
  if (typeof taskId !== 'string' || !UUID_RE.test(taskId)) return fail('That to-do no longer exists.')
  if (rawStatus !== 'open' && rawStatus !== 'doing' && rawStatus !== 'done') return fail('Pick To do, Doing or Done.')
  if (editor.seat === 'collaborator') {
    // A Collaborator moves their own to-dos, on a project they can read, and no other.
    const theirs = await getTaskInScope(taskId, editor.spaceId)
    if (!theirs || !mayChangeTodo(editor.seat, editor.profileId, theirs.assigneeProfileId)) return fail('That to-do belongs to someone else.')
    if (!theirs.planId || !(await getSpacePlan(editor.spaceId, theirs.planId))) return fail('That to-do no longer exists.')
  }
  let moved = await updateTaskStatusInScope(taskId, rawStatus, { spaceId: editor.spaceId })
  let task = moved ? await getTaskInScope(taskId, editor.spaceId) : null
  if (!moved && editor.seat === 'team') {
    const shared = await listSharedPlanIds(editor.spaceId)
    moved = shared.length > 0 && (await updateTaskStatusInPlans(taskId, rawStatus, shared))
    if (moved) task = await getTaskInPlans(taskId, shared)
  }
  if (!moved) return fail('That to-do could not be updated.')
  if (task?.planId) {
    await recordPlanActivity({
      planId: task.planId,
      actorProfileId: editor.profileId,
      actorSpaceId: editor.spaceId,
      kind: 'todo_done',
      summary: rawStatus === 'done' ? `Ticked off "${task.title}".` : `Moved "${task.title}" to ${TODO_STATUS_LABELS[rawStatus]}.`,
    })
  }
  revalidate(slug)
  return ok()
}

/** Set a to-do's labels (owner 2026-12-15: fixed fields plus Labels). This Space's own to-dos only. A
 *  to-do on a project is written only when the caller can read that project on their own session, so
 *  a Private project's to-do cannot be labelled by someone who is not on it. */
export async function setTodoLabels(slug: string, taskId: string, rawLabels: unknown): Promise<ActionResult<{ labels: string[] }>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this Space.')
  if (typeof taskId !== 'string' || !UUID_RE.test(taskId)) return fail('That to-do no longer exists.')
  const task = await getTaskInScope(taskId, editor.spaceId)
  if (!task) return fail('That to-do no longer exists.')
  if (task.planId && !(await getSpacePlan(editor.spaceId, task.planId))) return fail('That to-do no longer exists.')
  const labels = cleanLabels(rawLabels)
  if (!(await setTaskLabelsInScope(taskId, labels, editor.spaceId))) return fail('The labels could not be saved.')
  revalidate(slug)
  return ok({ labels })
}
