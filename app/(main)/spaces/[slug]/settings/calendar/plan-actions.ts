'use server'

import { revalidatePath } from 'next/cache'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { fail, isError, ok, type ActionResult } from '@/lib/action-result'
import {
  CLIENT_STAGE_ONLY,
  clientStage,
  clientStageLabel,
  isClientPlan,
  nextClientStageWrite,
  parseHoldUntilInput,
  parsePlanInput,
  planPublishLag,
  planTargetDef,
  type PlanInput,
} from '@/lib/calendar/plans'
import { planStageTransition, type WorkflowStage } from '@/lib/calendar/workflow-board'
import {
  archiveSpacePlanRows,
  deleteSpacePlanRows,
  getPlanAnchorDayKey,
  getSpacePlan,
  insertPlaybook,
  insertSpacePlan,
  listPlaybooks,
  listPlanPublishedEventIds,
  planHasPublishedEntry,
  setClientPlanStageRow,
  setPlanHoldRow,
  updateSpacePlan,
  transitionSpacePlanRows,
  answerPlanShareRow,
  getPlanShareRow,
  insertPlanShare,
  listPlanShareRows,
  listShareGuestNames,
  listSharedPlanIds,
  listPlansSharedWith,
  revokePlanShareRow,
} from '@/lib/calendar/plans-store'
import { resolveShareSubjects } from '@/lib/calendar/plan-share-subjects'
import {
  insertPlanComment,
  recordCommentMentions,
  listPlanCommentRows,
  removePlanCommentRow,
  resolveCommentAuthors,
  resolveCommentSpaces,
} from '@/lib/calendar/plan-comments-store'
import { mapPlanCommentRow, orderThread, parseCommentBody, type PlanCommentView } from '@/lib/calendar/plan-comments'
import { listPlanActivityRows, recordPlanActivity } from '@/lib/calendar/plan-activity-store'
import { latestActivity, mapPlanActivityRow, type PlanActivityView } from '@/lib/calendar/plan-activity'
import { notifyPlanMentions, notifyPlanMoment, planMentionTargets } from '@/lib/calendar/plan-notify'
import { newlyMentioned } from '@/lib/calendar/plan-notify-core'
import { mentionedProfileIds } from '@/lib/mentions/references'
import { mapPlanShareRow, parseShareAnswer, shareOptions, type PlanShareView } from '@/lib/calendar/plan-shares'
import { listAcceptedCollaborations } from '@/lib/spaces/collaborations'
import { copyPlaybookToPlan, runItAgain } from '@/lib/calendar/playbooks'
import {
  createTask,
  listTasks,
  listTasksInPlans,
  reanchorTaskDuesInScope,
  updateTaskStatusInPlans,
  updateTaskStatusInScope,
  type CrmTask,
} from '@/lib/crm/tasks'
import { moveAnchoredDues, normalizeOffsetDays, resolveDueFromOffset } from '@/lib/calendar/relative-schedule'
import { getCalendarEntryRow, listSpaceCalendarEntries } from '@/lib/calendar/entries-store'
import { listDayNotes } from '@/lib/calendar/day-notes-store'
import { productionPrefill, readinessGaps } from '@/lib/calendar/production-prefill'
import { availabilityWindow, busyDayKeysFor } from '@/lib/calendar/availability'
import { EVENT_MANIFEST } from '@/lib/studio/entities/event'
import { buildVeraProposal } from '@/lib/calendar/vera-plan'
import { createClient } from '@/lib/supabase/server'
import { dealIdsByPlan } from '@/lib/crm/client-plan'
import { deleteSpaceDeal } from '@/lib/crm/space-deal-writes'
import { DELETE_PROJECT_REFUSED, mayDeleteProject } from '@/lib/calendar/project-delete-guard'
import { listPlanEventIds, setEventPlan } from '@/lib/events/plan-link'
import { loadPlanAttendance } from '@/lib/events/event-stats'
import { listPlanLinkableEventRows, listSpaceEventSpans } from '@/lib/calendar/admin-calendar'
import { dayInZone } from '@/lib/time/zone'
import { isOpenTask } from '@/lib/crm/tasks-core'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function resolveEditor(slug: string): Promise<{ spaceId: string; profileId: string } | null> {
  if (typeof slug !== 'string') return null
  const caller = await getCallerProfile()
  if (!caller?.id) return null
  const space = await getVisibleSpaceBySlug(slug, caller.id)
  if (!space) return null
  const caps = await getSpaceCapabilities(space, caller.id, { freshMembership: true })
  if (!caps.canEditProfile || !spaceFunctionAccess(space, 'events', caps.role)) return null
  return { spaceId: space.id, profileId: caller.id }
}

function revalidate(slug: string) {
  revalidatePath(`/spaces/${slug}/settings/calendar`)
  revalidatePath(`/spaces/${slug}/calendar`)
  // The Plans page draws the same Plans (SCAN-1403).
  revalidatePath(`/spaces/${slug}/settings/plans`)
}

/**
 * The gate for anything that writes a PLAN id through the service-role task seam.
 *
 * `resolveEditor` proves the caller may edit THIS Space. It says nothing about the plan id the
 * browser sent, and crm_tasks is written with the admin client, so a plan id belonging to another
 * Space used to be accepted and stamped onto a to-do nobody in this Space could see. `getSpacePlan`
 * re-reads the plan on the CALLER session filtered by `space_id`, so the plan must be this Space's
 * and RLS must also allow it. Every plan-scoped task write goes through here.
 */
async function editorPlan(
  slug: string,
  planId: string,
): Promise<{ spaceId: string; profileId: string } | { error: string }> {
  const editor = await resolveEditor(slug)
  if (!editor) return { error: 'You do not have access to this calendar.' }
  if (typeof planId !== 'string' || !UUID_RE.test(planId)) return { error: 'That Plan no longer exists.' }
  const plan = await getSpacePlan(editor.spaceId, planId)
  if (!plan) return { error: 'That Plan no longer exists.' }
  return editor
}

export async function saveSpacePlan(
  slug: string,
  planId: string | null,
  input: PlanInput,
): Promise<ActionResult<{ id: string }>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this calendar.')
  if (planId !== null && !UUID_RE.test(planId)) return fail('That Plan no longer exists.')
  const parsed = parsePlanInput(input)
  if ('error' in parsed) return fail(parsed.error)
  const { stage, ...details } = parsed.data
  const res = planId
    ? await updateSpacePlan(editor.spaceId, planId, details)
    : await insertSpacePlan(editor.spaceId, parsed.data, editor.profileId)
  if ('error' in res) return fail(res.error)
  if (planId && isClientPlan(res.data)) {
    // A client Plan moves through its own stages (SCAN-1405), and only when the person chose a new
    // one: a save that left the stage alone writes nothing to the column, and the event RPC below
    // never runs for it, so a client Plan is never put back on an event step.
    const next = nextClientStageWrite(input.stage, res.data.clientStage)
    if (next) {
      const moved = await setClientPlanStageRow(editor.spaceId, planId, next)
      if ('error' in moved) {
        revalidate(slug)
        return fail(moved.error)
      }
    }
  } else if (planId) {
    const moved = await transitionPlanStageForEditor(editor.spaceId, planId, stage)
    if ('error' in moved) return fail(moved.error)
  }
  await recordPlanActivity({
    planId: res.data.id,
    actorProfileId: editor.profileId,
    actorSpaceId: editor.spaceId,
    kind: 'field',
    summary: planId ? 'Saved the Plan details.' : `Started "${parsed.data.title}".`,
  })
  revalidate(slug)
  return ok({ id: res.data.id })
}

/**
 * Change a Plan's title or its notes and nothing else (the Details panel's inline fields). `saveSpacePlan`
 * rewrites every field a Plan has, links and files included, from a whole form; this writes only the
 * keys given, so an inline rename can never clear what the panel did not show. The Plan must be this
 * Space's own (`editorPlan`).
 */
export async function editPlanText(
  slug: string,
  planId: string,
  rawPatch: { title?: unknown; notes?: unknown },
): Promise<ActionResult<void>> {
  const editor = await editorPlan(slug, planId)
  if ('error' in editor) return fail(editor.error)
  if (!rawPatch || typeof rawPatch !== 'object') return fail('There was nothing to change.')
  const patch: { title?: string; notes?: string | null } = {}
  if ('title' in rawPatch) {
    const parsed = parsePlanInput({ title: typeof rawPatch.title === 'string' ? rawPatch.title : '' })
    if ('error' in parsed) return fail(parsed.error)
    patch.title = parsed.data.title
  }
  if ('notes' in rawPatch) {
    const parsed = parsePlanInput({ title: 'x', notes: typeof rawPatch.notes === 'string' ? rawPatch.notes : '' })
    if ('error' in parsed) return fail(parsed.error)
    patch.notes = parsed.data.notes
  }
  if (Object.keys(patch).length === 0) return fail('There was nothing to change.')
  // The notes as they stood, so a tag that was already there tells nobody a second time (SCAN-1416).
  const before = patch.notes !== undefined ? await getSpacePlan(editor.spaceId, planId) : null
  const res = await updateSpacePlan(editor.spaceId, planId, patch)
  if ('error' in res) return fail(res.error)
  if (patch.notes) {
    // A tag with @ in the project's own notes reaches the person tagged, the same as one in a comment.
    const tagged = newlyMentioned(mentionedProfileIds(before?.notes ?? ''), mentionedProfileIds(patch.notes))
    const targets = await planMentionTargets({ planId, hostSpaceId: editor.spaceId, actorProfileId: editor.profileId, profileIds: tagged })
    await notifyPlanMentions({ planId, planTitle: res.data.title, actorProfileId: editor.profileId, taskId: null, body: patch.notes, targets, hostSpaceId: editor.spaceId, inNotes: true })
  }
  await recordPlanActivity({
    planId,
    actorProfileId: editor.profileId,
    actorSpaceId: editor.spaceId,
    kind: 'field',
    summary: patch.title !== undefined ? 'Renamed the Plan.' : 'Updated the notes.',
  })
  revalidate(slug)
  return ok()
}

async function transitionPlanStageForEditor(spaceId: string, planId: string, stage: string) {
  const transition = planStageTransition(stage)
  if (!transition) return { error: 'Choose a valid Plan stage.' } as const
  return transitionSpacePlanRows(spaceId, planId, transition.stage)
}

/** The only operator action that changes lifecycle stage: the Plan leads and every linked date follows. */
export async function transitionPlanStage(
  slug: string,
  planId: string,
  stage: WorkflowStage,
): Promise<ActionResult<void>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this calendar.')
  if (!UUID_RE.test(planId)) return fail('That Plan no longer exists.')
  // A client Plan is never dragged onto an event step (SCAN-1405). Calling it off is still allowed.
  if (stage !== 'cancelled' && isClientPlan(await getSpacePlan(editor.spaceId, planId))) return fail(CLIENT_STAGE_ONLY)
  const moved = await transitionPlanStageForEditor(editor.spaceId, planId, stage)
  if ('error' in moved) return fail(moved.error)
  await recordPlanActivity({
    planId,
    actorProfileId: editor.profileId,
    actorSpaceId: editor.spaceId,
    kind: 'stage',
    summary: stage === 'cancelled' ? 'Moved the project to Deferred.' : `Moved the Plan to ${planStageTransition(stage)?.label ?? stage}.`,
  })
  revalidate(slug)
  return ok()
}

/** The board card's Move to (owner 2026-12-01: move a project "without it fully opening"). A deal moves
 *  through its own stages, and can still be called off; every other project through the board's, by the
 *  same transition the drawer uses. The project must be this Space's own (`editorPlan`). */
export async function moveProjectStage(slug: string, planId: string, rawStage: unknown): Promise<ActionResult<void>> {
  const editor = await editorPlan(slug, planId)
  if ('error' in editor) return fail(editor.error)
  if (typeof rawStage !== 'string') return fail('Choose a stage.')
  if (rawStage !== 'cancelled' && isClientPlan(await getSpacePlan(editor.spaceId, planId))) {
    const next = clientStage(rawStage)
    if (!next) return fail('Choose one of the deal stages.')
    const moved = await setClientPlanStageRow(editor.spaceId, planId, next)
    if ('error' in moved) return fail(moved.error)
    await recordPlanActivity({
      planId,
      actorProfileId: editor.profileId,
      actorSpaceId: editor.spaceId,
      kind: 'stage',
      summary: `Moved the Plan to ${clientStageLabel(next)}.`,
    })
    revalidate(slug)
    return ok()
  }
  return transitionPlanStage(slug, planId, rawStage as WorkflowStage)
}

/**
 * "Archive Plan" (HYG-120). The only way out for a Plan started by mistake, and what the e2e suite
 * tears its own Plans down with, since the test step holds no service-role key and can only go
 * through the product. Gated like every other Plan write: `editorPlan` proves the caller may edit
 * THIS Space and that the id is one of this Space's Plans.
 */
/**
 * Hold a Plan's dates until a day, or release the hold (null or empty). The Plan must be this
 * Space's own (`editorPlan`); the day must be a real calendar day. Releasing a LAPSED hold on its
 * own is the pass 8 cron, not this door. The Plan's record says what the team did.
 */
export async function setPlanHold(slug: string, planId: string, rawHoldUntil: unknown): Promise<ActionResult<void>> {
  const editor = await editorPlan(slug, planId)
  if ('error' in editor) return fail(editor.error)
  const parsed = parseHoldUntilInput(rawHoldUntil)
  if ('error' in parsed) return fail(parsed.error)
  const res = await setPlanHoldRow(editor.spaceId, planId, parsed.holdUntil)
  if ('error' in res) return fail(res.error)
  await recordPlanActivity({
    planId,
    actorProfileId: editor.profileId,
    actorSpaceId: editor.spaceId,
    kind: 'field',
    summary: parsed.holdUntil ? `Holding the dates until ${parsed.holdUntil}.` : 'Released the hold on the dates.',
  })
  revalidate(slug)
  return ok()
}

export async function archiveSpacePlan(slug: string, planId: string): Promise<ActionResult<void>> {
  const editor = await editorPlan(slug, planId)
  if ('error' in editor) return fail(editor.error)
  // Pencilled dates go, event-backed dates unlink, then archived_at is stamped (plans-store.ts).
  const res = await archiveSpacePlanRows(editor.spaceId, planId)
  if ('error' in res) return fail(res.error)
  await recordPlanActivity({ planId, actorProfileId: editor.profileId, actorSpaceId: editor.spaceId, kind: 'field', summary: 'Archived the Plan.' })
  revalidate(slug)
  return ok()
}

/**
 * Delete a project for good (owner 2026-12-01: "just delete a mutafucka and make it go away forever").
 * Works on an open or a Deferred (archived) project alike. With `withDeal`, the deal the project carries
 * is deleted from the pipeline too, through the Space deal gate; otherwise the deal stays and waits on
 * the board as a deal with no project.
 */
export async function deleteSpacePlan(slug: string, planId: string, withDeal = false): Promise<ActionResult<void>> {
  const editor = await editorPlan(slug, planId)
  if ('error' in editor) return fail(editor.error)
  // Narrower than editing (project-delete-guard.ts): the owner, the starter, or a Space admin.
  const plan = await getSpacePlan(editor.spaceId, planId)
  const space = await getVisibleSpaceBySlug(slug, editor.profileId)
  const caps = space ? await getSpaceCapabilities(space, editor.profileId, { freshMembership: true }) : null
  if (!plan || !mayDeleteProject(plan, editor.profileId, caps?.isAdmin === true)) return fail(DELETE_PROJECT_REFUSED)
  const dealId = withDeal === true ? ((await dealIdsByPlan(editor.spaceId, { includeArchived: true }))[planId] ?? null) : null
  const res = await deleteSpacePlanRows(editor.spaceId, planId)
  if ('error' in res) return fail(res.error)
  if (dealId) {
    const gone = await deleteSpaceDeal(slug, dealId)
    revalidate(slug)
    if (isError(gone)) return fail('The project is deleted. Its deal is still in the pipeline: ' + gone.error)
    return ok()
  }
  revalidate(slug)
  return ok()
}

/**
 * Add one to-do to a Plan, either on a FIXED date or ANCHORED to the Plan's date.
 *
 * An anchored to-do stores the offset AND the due date it resolves to right now: the offset is the
 * truth that survives the date moving, the resolved `due_at` is what every existing reader (the
 * drawer list, the due-date calendar items, `isOverdue`) already knows how to show. Storing only the
 * offset is what made this column dead — nothing resolved it, so an anchored to-do looked undated
 * everywhere in the product.
 *
 * When the Plan has no live date yet the offset is still stored and `due_at` stays null. It fills in
 * the moment a date is penciled in, because `reanchorPlanTodos` resolves against the anchor rather
 * than against whatever was true at creation.
 */
export async function addPlanTodo(
  slug: string,
  planId: string,
  title: string,
  dueAt?: string | null,
  dueOffsetDays?: number | null,
): Promise<ActionResult<void>> {
  const editor = await editorPlan(slug, planId)
  if ('error' in editor) return fail(editor.error)
  const offset = normalizeOffsetDays(dueOffsetDays ?? null)
  let resolvedDueAt = dueAt ?? null
  if (offset !== null) {
    const anchorDay = await getPlanAnchorDayKey(editor.spaceId, planId)
    const day = anchorDay ? resolveDueFromOffset(anchorDay, offset) : null
    resolvedDueAt = day ? `${day}T12:00:00.000Z` : null
  }
  const created = await createTask(
    {
      createdBy: editor.profileId,
      title,
      dueAt: resolvedDueAt,
      planId,
      dueOffsetDays: offset,
      once: true,
    },
    editor.spaceId,
  )
  if (!created) return fail('That to-do could not be saved.')
  if (!created.repeated) await recordPlanActivity({ planId, actorProfileId: editor.profileId, actorSpaceId: editor.spaceId, kind: 'todo_added', summary: `Added the to-do "${title.trim()}".` })
  revalidate(slug)
  return ok()
}

/**
 * MOVE THE DATE, MOVE THE PREP LIST. The payoff of relative scheduling, and the only part of it that
 * delivers the value: every to-do anchored to this Plan is re-resolved against the Plan's current
 * date, and a to-do with a fixed date is left exactly where it is.
 *
 * Called from the drawer (an owner can ask for it) and, the case that matters, automatically by
 * `saveCalendarEntry` whenever a date that belongs to a Plan actually changes day. It re-READS the
 * anchor rather than trusting a day key from the caller, so the two entry points cannot disagree
 * and a stale browser cannot drag a checklist somewhere the calendar never went.
 *
 * FAIL-LOUD ON A SHORTFALL: if fewer rows move than were meant to, the caller is told. A checklist
 * half-moved is worse than one that did not move, and a swallowed one is an invisible regression.
 */
export async function reanchorPlanTodos(
  slug: string,
  planId: string,
): Promise<ActionResult<{ moved: number; anchorDay: string | null }>> {
  const editor = await editorPlan(slug, planId)
  if ('error' in editor) return fail(editor.error)
  const anchorDay = await getPlanAnchorDayKey(editor.spaceId, planId)
  if (!anchorDay) return ok({ moved: 0, anchorDay: null })
  const todos = await listTasks({ spaceId: editor.spaceId, planId, limit: 200 })
  const moves = moveAnchoredDues(
    todos.map((t) => ({ id: t.id, dueOffsetDays: t.dueOffsetDays, dueAt: t.dueAt })),
    anchorDay,
  )
  if (moves.length === 0) return ok({ moved: 0, anchorDay })
  const moved = await reanchorTaskDuesInScope(moves, { spaceId: editor.spaceId, planId })
  revalidate(slug)
  if (moved < moves.length) return fail('Some to-dos did not move with the date. Open the Plan and check them.')
  return ok({ moved, anchorDay })
}

export async function listPlanTodos(slug: string, planId?: string): Promise<CrmTask[]> {
  const editor = await resolveEditor(slug)
  if (!editor) return []
  // A guest reading a Plan shared with it sees that Plan's to-dos too (LIVE-544): the read is
  // bound to the one plan id the session proved through the accepted share.
  if (planId && UUID_RE.test(planId)) {
    const side = await planSide(slug, planId)
    if ('error' in side) return []
    if (side.side === 'guest') return listTasksInPlans([planId], 200)
  }
  const all = await listTasks({ spaceId: editor.spaceId, planId: planId ?? null, limit: 200 })
  return all
}

/**
 * Tick a plan to-do off, or put it back. The other half of `addPlanTodo`: without it the readiness
 * bar in the drawer counts open to-dos that nothing this Space can reach could ever close, so the
 * checklist only ever grows. The status write is scoped to this Space AND this Plan, so an id from
 * elsewhere matches no row and reports a miss instead of moving a stranger's task.
 */
export async function setPlanTodoDone(
  slug: string,
  planId: string,
  todoId: string,
  done: boolean,
): Promise<ActionResult<void>> {
  // The host is proven the way every Plan write is; a guest is proven through its accepted share
  // (LIVE-544), and ticks inside the one shared Plan it proved. Either way an id from elsewhere
  // matches no row.
  const own = await editorPlan(slug, planId)
  const editor = 'error' in own ? await planSide(slug, planId) : { ...own, side: 'host' as const }
  if ('error' in editor) return fail(editor.error)
  if (typeof todoId !== 'string' || !UUID_RE.test(todoId)) return fail('That to-do no longer exists.')
  const moved =
    editor.side === 'host'
      ? await updateTaskStatusInScope(todoId, done ? 'done' : 'open', { spaceId: editor.spaceId, planId })
      : await updateTaskStatusInPlans(todoId, done ? 'done' : 'open', [planId])
  if (!moved) return fail('That to-do could not be updated.')
  await recordPlanActivity({
    planId,
    actorProfileId: editor.profileId,
    actorSpaceId: editor.spaceId,
    kind: 'todo_done',
    summary: done ? 'Ticked off a to-do.' : 'Put a to-do back on the list.',
  })
  revalidate(slug)
  return ok()
}

export async function planReadiness(
  slug: string,
  planId: string,
  entryId: string | null,
): Promise<{ gaps: string[]; href: string | null }> {
  const editor = await resolveEditor(slug)
  if (!editor) return { gaps: [], href: null }
  const plan = await getSpacePlan(editor.spaceId, planId)
  if (!plan) return { gaps: [], href: null }
  const entry = entryId && UUID_RE.test(entryId) ? await getCalendarEntryRow(editor.spaceId, entryId) : null
  const prefill = entry ? productionPrefill(plan, entry) : null
  // ONLY AN EVENT WAITS ON THE EVENT'S FIELDS (owner 2026-12-15): a program or a team project was told
  // it still needed a title, a date and a place "before this can go live". Those are an event's gaps.
  const required = (plan.targetKind === 'event' ? EVENT_MANIFEST.fields : [])
    .filter((f) => f.required)
    .map((f) => ({
      path: f.path,
      label: f.label,
      value: prefill ? String((prefill as unknown as Record<string, unknown>)[f.path] ?? '') : '',
    }))
  const todos = await listTasks({ spaceId: editor.spaceId, planId, limit: 100 })
  const openTodoCount = todos.filter((t) => isOpenTask(t.status)).length
  // A client Plan goes live for nobody (SCAN-1405): no event fields to fill and no Studio to open,
  // only its open to-dos.
  if (isClientPlan(plan)) return { gaps: readinessGaps({ required: [], openTodoCount }), href: null }
  const href = planTargetDef(plan.targetKind).createHref?.({
    spaceId: editor.spaceId,
    spaceSlug: slug,
    planId: plan.id,
    entryId: entryId ?? undefined,
  })
  const gaps = readinessGaps({ required, openTodoCount })
  // THE GATE ON THE PUBLISH SEAM'S FAIL-SAFE (PROG-CAL3). Advancing the Plan on publish is
  // best-effort by design — see closeProductionSeam in app/(main)/events/actions.ts — so the lag it
  // can leave behind is derived from the data and shown HERE, where the operator can fix it with
  // one save, rather than living only in a log line nobody opens.
  const lag = planPublishLag({
    stage: plan.stage,
    targetKind: plan.targetKind,
    hasPublishedEvent: await planHasPublishedEntry(editor.spaceId, plan.id),
  })
  if (lag) gaps.unshift(lag)
  return { gaps, href: href ?? null }
}

/** The Space's events, for putting one back on a Plan by hand. The repair door for a link that was
 *  never editable after create (PROG-CAL3): before this, `plan_id` could only be set at creation. */
export async function listPlanLinkableEvents(
  slug: string,
): Promise<{ id: string; title: string; whenLabel: string; planId: string | null }[]> {
  const editor = await resolveEditor(slug)
  if (!editor) return []
  // Through lib/calendar/admin-calendar.ts, the ONE file the publication gate lets opt out of
  // listEventsForSpace's published-only default (lib/events/space-events-gate.test.ts freezes that
  // list). Manager-gated by resolveEditor above, exactly like every other caller of that module.
  return listPlanLinkableEventRows(editor.spaceId)
}

/** Attach an existing event to this Plan, or detach it when `eventId` is empty. */
export async function attachEventToPlan(
  slug: string,
  planId: string,
  eventId: string,
): Promise<ActionResult<void>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this calendar.')
  if (!UUID_RE.test(planId) || !UUID_RE.test(eventId)) return fail('Pick an event to link.')
  const res = await setEventPlan(eventId, planId, editor.spaceId)
  if ('error' in res) return fail(res.error)
  await recordPlanActivity({ planId, actorProfileId: editor.profileId, actorSpaceId: editor.spaceId, kind: 'date_added', summary: 'Linked an event already on the calendar to the Plan.' })
  revalidate(slug)
  revalidatePath('/events', 'layout')
  return ok()
}

export async function savePlaybook(
  slug: string,
  input: { title: string; eventType: string; taskTitles: string[]; notes: string | null },
): Promise<ActionResult<void>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this calendar.')
  const res = await insertPlaybook(editor.spaceId, input, editor.profileId)
  if ('error' in res) return fail(res.error)
  revalidate(slug)
  return ok()
}

export async function startPlanFromPlaybook(slug: string, playbookId: string): Promise<ActionResult<{ id: string }>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this calendar.')
  const books = await listPlaybooks(editor.spaceId)
  const book = books.find((b) => b.id === playbookId)
  if (!book) return fail('That template is gone.')
  const seed = copyPlaybookToPlan(book)
  const created = await saveSpacePlan(slug, null, { title: seed.title, notes: seed.notes, playbookId: book.id })
  if (isError(created)) return created
  for (const title of seed.taskTitles) {
    await createTask({ createdBy: editor.profileId, title, planId: created.data.id }, editor.spaceId)
  }
  revalidate(slug)
  return created
}

/** Copy a Plan and its checklist into a new Plan at Pencil. Returns the new Plan's id AND title so
 *  the drawer can say which Plan it made (LIVE-467): a button that writes a row and reports nothing
 *  is one people press twice. */
export async function runPlanAgain(slug: string, planId: string): Promise<ActionResult<{ id: string; title: string }>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this calendar.')
  const plan = await getSpacePlan(editor.spaceId, planId)
  if (!plan) return fail('That Plan no longer exists.')
  const todos = await listTasks({ spaceId: editor.spaceId, planId, limit: 100 })
  const seed = runItAgain({
    title: plan.title,
    notes: plan.notes,
    tasks: todos.map((t) => ({ title: t.title, dueOffsetDays: t.dueOffsetDays })),
  })
  const created = await saveSpacePlan(slug, null, { title: seed.title, notes: seed.notes, targetKind: plan.targetKind })
  if (isError(created)) return created
  for (const task of seed.tasks) {
    // The offset comes along; the resolved due date does not. The new Plan has no date yet, so the
    // copies resolve the moment one is penciled in and `reanchorPlanTodos` runs.
    await createTask(
      {
        createdBy: editor.profileId,
        title: task.title,
        planId: created.data.id,
        dueOffsetDays: task.dueOffsetDays,
      },
      editor.spaceId,
    )
  }
  revalidate(slug)
  return ok({ id: created.data.id, title: seed.title })
}

/**
 * ASK VERA (ADR-1386 P6, PROG-CAL6). Everything here is a proposal the drawer shows unpublished;
 * nothing is written. The two inputs that make the proposal honest are read HERE, from this Space
 * and no other, because the library (lib/calendar/vera-plan.ts) is pure and can only be as true as
 * what it is handed:
 *
 *   AVAILABILITY. The busy set is this Space's real calendar for the 90 days after the day
 *   suggestions start from (the Plan's own date when it is still ahead, else today): its private
 *   entries (Pencils, Unavailable time) and day notes on the caller's session, and its own events,
 *   drafts included, through the one module the publication gate lets read them. An empty set here
 *   used to be a literal, so Vera offered dates the team was already holding.
 *
 *   THE RECAP. For a Plan in production the attendance is read from the record of the events the
 *   Plan became (both halves of the link, `events.plan_id` and `published_event_id`), counted by
 *   lib/events/attendance.ts. Null means that record is empty, computed, not assumed. "Ran late" is
 *   gone from the recap: nothing in the data says when an event actually ended.
 */
export async function veraPlanProposal(slug: string, planId: string) {
  const editor = await resolveEditor(slug)
  if (!editor) return null
  const plan = await getSpacePlan(editor.spaceId, planId)
  if (!plan) return null
  const todos = await listTasks({ spaceId: editor.spaceId, planId, limit: 50 })
  const today = dayInZone(new Date())
  const anchorDay = await getPlanAnchorDayKey(editor.spaceId, plan.id)
  const fromDayKey = anchorDay && anchorDay > today ? anchorDay : today
  const window = availabilityWindow(fromDayKey)
  const [entries, events, dayNotes] = await Promise.all([
    listSpaceCalendarEntries(editor.spaceId, window.fromDay, window.toDay),
    listSpaceEventSpans(editor.spaceId),
    listDayNotes(editor.spaceId),
  ])
  const busyDayKeys = busyDayKeysFor({ entries, events, dayNotes, fromDay: window.fromDay, toDay: window.toDay })
  return buildVeraProposal({
    pastTaskTitles: todos.map((t) => t.title),
    busyDayKeys,
    preferredWeekdays: [0, 6],
    fromDayKey,
    gaps: readinessGaps({
      required: EVENT_MANIFEST.fields.filter((f) => f.required).map((f) => ({ path: f.path, label: f.label, value: plan.title })),
      openTodoCount: todos.filter((t) => isOpenTask(t.status)).length,
    }),
    recap: plan.stage === 'production' ? { title: plan.title, attendance: await planAttendance(editor.spaceId, plan.id) } : null,
  })
}

/** The count behind the recap: the union of both halves of the Plan-to-event link, then the record. */
async function planAttendance(spaceId: string, planId: string): Promise<number | null> {
  const [linked, published] = await Promise.all([
    listPlanEventIds(spaceId, planId),
    listPlanPublishedEventIds(spaceId, planId),
  ])
  const eventIds = [...new Set([...linked, ...published])]
  return eventIds.length ? loadPlanAttendance(eventIds) : null
}

export async function acceptVeraChecklist(slug: string, planId: string, titles: string[]): Promise<ActionResult<void>> {
  const editor = await editorPlan(slug, planId)
  if ('error' in editor) return fail(editor.error)
  const accepted = titles.slice(0, 20)
  for (const title of accepted) {
    await createTask({ createdBy: editor.profileId, title, planId }, editor.spaceId)
  }
  if (accepted.length > 0) {
    await recordPlanActivity({
      planId,
      actorProfileId: editor.profileId,
      actorSpaceId: editor.spaceId,
      kind: 'todo_added',
      summary: `Added ${accepted.length} to-do${accepted.length === 1 ? '' : 's'} Vera suggested.`,
    })
  }
  revalidate(slug)
  return ok()
}

// ── SHARING A PLAN IS A HANDSHAKE (PROG-CAL7 Together, LIVE-541) ─────────────────────────────
//
// Three doors and one read. The HOST offers a Plan of its own to a Space it already has an ACCEPTED
// collaboration with (lib/spaces/collaborations.ts, ADR-799), and the share lands PENDING: the
// guest was never asked before, because this action wrote `accepted` with the host as responder and
// three of the table's four states were unreachable. The GUEST answers a pending share addressed
// to its own Space, accepted or declined, on its own session. The host may take an active share
// back. Every door re-checks the side it serves before the write, and the store keys each write
// by that side too, so a share id from the browser can never move a share the caller does not own.

/** The picker and the list for the host drawer: who may still be offered this Plan, by name, and
 *  every share it has made, in its state. */
export async function listPlanShares(
  slug: string,
  planId: string,
): Promise<ActionResult<{ options: { value: string; label: string }[]; shares: PlanShareView[] }>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this calendar.')
  if (!UUID_RE.test(planId)) return fail('That Plan is not on this calendar.')
  const plan = await getSpacePlan(editor.spaceId, planId)
  if (!plan) return fail('That Plan is not on this calendar.')
  const collaborators = await acceptedCollaborators(editor.spaceId)
  const names = new Map(collaborators.map((c) => [c.id, c.name]))
  const rows = await listPlanShareRows(planId)
  const unnamed = rows.map((row) => row.guest_space_id).filter((id) => !names.has(id))
  if (unnamed.length) for (const [id, name] of await listShareGuestNames(unnamed)) names.set(id, name)
  const shares = rows.map((row) => mapPlanShareRow(row, names.get(row.guest_space_id) ?? null))
  return ok({ options: shareOptions(collaborators, shares), shares })
}

/** The Spaces this one may offer a Plan to: its accepted collaborations, partner resolved. */
async function acceptedCollaborators(spaceId: string): Promise<{ id: string; name: string }[]> {
  return (await listAcceptedCollaborations(spaceId)).map((c) => ({ id: c.partner.id, name: c.partner.name }))
}

export async function sharePlanWithSpace(
  slug: string,
  planId: string,
  guestSpaceId: string,
): Promise<ActionResult<{ id: string }>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this calendar.')
  if (!UUID_RE.test(planId) || !UUID_RE.test(guestSpaceId)) return fail('Pick a Space to share with.')
  if (guestSpaceId === editor.spaceId) return fail('That is this Space. Pick one you collaborate with.')
  const plan = await getSpacePlan(editor.spaceId, planId)
  if (!plan) return fail('That Plan is not on this calendar.')
  const collaborators = await acceptedCollaborators(editor.spaceId)
  if (!collaborators.some((c) => c.id === guestSpaceId)) {
    return fail('Pick a Space you already collaborate with. Collaborations are made on the Collaborators page.')
  }
  // PENDING, spelled here: the guest answers from their own calendar, never the host for them.
  const inserted = await insertPlanShare({ planId, guestSpaceId, requestedBy: editor.profileId, status: 'pending' })
  if ('error' in inserted) return fail(inserted.error)
  const guestName = collaborators.find((c) => c.id === guestSpaceId)?.name ?? 'a Space you collaborate with'
  await recordPlanActivity({ planId, actorProfileId: editor.profileId, actorSpaceId: editor.spaceId, kind: 'shared', summary: `Offered the Plan to ${guestName}.` })
  // The guest's approvers hear about the offer through their own switches (LIVE-545).
  await notifyPlanMoment({ event: 'plan.share', moment: 'requested', planId, planTitle: plan.title, toSpaceId: guestSpaceId, fromSpaceId: editor.spaceId, actorProfileId: editor.profileId })
  revalidate(slug)
  return ok({ id: inserted.id })
}

/** The guest's answer to a share addressed to its Space. `slug` is the GUEST Space. */
export async function respondToPlanShare(slug: string, shareId: string, rawAnswer: unknown): Promise<ActionResult<void>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this calendar.')
  const answer = parseShareAnswer(rawAnswer)
  if (!answer || !UUID_RE.test(shareId)) return fail('Say yes or no to the share.')
  const share = await getPlanShareRow(shareId)
  const answered = await answerPlanShareRow(shareId, editor.spaceId, answer, editor.profileId)
  if ('error' in answered) return fail(answered.error)
  // A yes is recorded on the Plan the guest may now read; a no leaves the guest outside the record,
  // by the same lock that keeps a pending Space from reading it. The host sees the state on its list.
  if (answer === 'accepted' && share) {
    await recordPlanActivity({ planId: share.plan_id, actorProfileId: editor.profileId, actorSpaceId: editor.spaceId, kind: 'share_answered', summary: 'Said yes to working the Plan together.' })
  }
  // The host's approvers hear the answer either way (LIVE-545). The Plan's title and host come
  // off the session read the guest may make on an accepted Plan, or the offer's resolver before.
  if (share) {
    const subject = (await resolveShareSubjects([share.plan_id])).get(share.plan_id)
    if (subject) {
      await notifyPlanMoment({ event: 'plan.share', moment: answer, planId: share.plan_id, planTitle: subject.title, toSpaceId: subject.hostSpaceId, fromSpaceId: editor.spaceId, actorProfileId: editor.profileId })
    }
  }
  revalidate(slug)
  return ok()
}

/** The host takes a share back. The Plan is proven to be this Space's before the write. */
export async function revokePlanShare(slug: string, shareId: string): Promise<ActionResult<void>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this calendar.')
  if (!UUID_RE.test(shareId)) return fail('That share is not active.')
  const share = await getPlanShareRow(shareId)
  if (!share) return fail('That share is not active.')
  const plan = await getSpacePlan(editor.spaceId, share.plan_id)
  if (!plan) return fail('That Plan is not on this calendar.')
  const revoked = await revokePlanShareRow(shareId, plan.id, editor.profileId)
  if ('error' in revoked) return fail(revoked.error)
  await recordPlanActivity({ planId: plan.id, actorProfileId: editor.profileId, actorSpaceId: editor.spaceId, kind: 'share_revoked', summary: 'Took a share back.' })
  revalidate(slug)
  return ok()
}

/**
 * The team feed the settings sheet copies (pass 9): the Space's live link, made once if it has none.
 * Reading never rotates, so copying it twice hands out the same link and nobody's subscription dies.
 * Rotating stays its own press (rotatePrivateCalendarFeed).
 */
export async function ensurePrivateCalendarFeed(slug: string): Promise<ActionResult<{ token: string }>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this calendar.')
  const db = await createClient()
  const { data } = await db
    .from('space_calendar_private_feeds')
    .select('token')
    .eq('space_id', editor.spaceId)
    .is('revoked_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  const live = (data as { token: string } | null)?.token
  if (live) return ok({ token: live })
  return rotatePrivateCalendarFeed(slug)
}

export async function rotatePrivateCalendarFeed(slug: string): Promise<ActionResult<{ token: string }>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this calendar.')
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  const token = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
  const db = await createClient()
  const retired = await db
    .from('space_calendar_private_feeds')
    .update({ revoked_at: new Date().toISOString() })
    .eq('space_id', editor.spaceId)
    .is('revoked_at', null)
  // Never hand out a new link while saying the old one stopped when it did not.
  if (retired.error) return fail('The old link could not be turned off. Try again.')
  const { error } = await db.from('space_calendar_private_feeds').insert({
    space_id: editor.spaceId,
    token,
    created_by: editor.profileId,
  })
  if (error) return fail('The private feed could not be created.')
  revalidate(slug)
  return ok({ token })
}

// ── THE THREAD (PROG-CAL7 Together, LIVE-542) ────────────────────────────────────────────────────
//
// Either side of an accepted share may read and write the comments under a Plan: the host, whose
// Plan it is, or a guest whose Space an accepted share names. RLS on space_plan_comments decides
// again on the session with the same two helpers; the gate here refuses early and says why.

async function planSide(
  slug: string,
  planId: string,
): Promise<{ spaceId: string; profileId: string; side: 'host' | 'guest'; planTitle: string; hostSpaceId: string } | { error: string }> {
  const editor = await resolveEditor(slug)
  if (!editor) return { error: 'You do not have access to this calendar.' }
  if (typeof planId !== 'string' || !UUID_RE.test(planId)) return { error: 'That Plan no longer exists.' }
  const own = await getSpacePlan(editor.spaceId, planId)
  if (own) return { ...editor, side: 'host', planTitle: own.title, hostSpaceId: own.spaceId }
  const shared = await listSharedPlanIds(editor.spaceId)
  if (shared.includes(planId)) {
    const plan = (await listPlansSharedWith(editor.spaceId)).find((p) => p.id === planId)
    if (plan) return { ...editor, side: 'guest', planTitle: plan.title, hostSpaceId: plan.spaceId }
  }
  return { error: 'That Plan no longer exists.' }
}

/** Every comment of the Plan the caller may read, oldest first, with names resolved as far as the
 *  session can see them and `mine` marked so the drawer offers Take back on the right ones. */
export async function listPlanComments(slug: string, planId: string): Promise<ActionResult<PlanCommentView[]>> {
  const side = await planSide(slug, planId)
  if ('error' in side) return fail(side.error)
  const rows = await listPlanCommentRows(planId)
  const [authors, spaces] = await Promise.all([
    resolveCommentAuthors(rows.map((r) => r.author_profile_id).filter((id): id is string => id !== null)),
    resolveCommentSpaces(rows.map((r) => r.space_id)),
  ])
  return ok(
    orderThread(
      rows.map((r) =>
        mapPlanCommentRow(
          r,
          {
            authorName: r.author_profile_id ? (authors.get(r.author_profile_id) ?? null) : null,
            spaceName: spaces.get(r.space_id) ?? null,
          },
          side.profileId,
        ),
      ),
    ),
  )
}

/**
 * Post a comment on the Plan (taskId null) or under one of its to-dos. A to-do thread hangs under
 * a to-do OF THIS PLAN, proven through the Plan-scoped task list of the caller's Space: for the
 * host that is the Plan's list; for a guest it is empty until LIVE-544 hands to-dos across, so a
 * guest talks on the Plan itself for now. The insert runs on the session, as the caller, from
 * the Space they work the Plan in.
 */
export async function postPlanComment(
  slug: string,
  planId: string,
  taskId: string | null,
  rawBody: unknown,
): Promise<ActionResult<{ id: string }>> {
  const side = await planSide(slug, planId)
  if ('error' in side) return fail(side.error)
  const parsed = parseCommentBody(rawBody)
  if ('error' in parsed) return fail(parsed.error)
  let task: string | null = null
  if (taskId !== null && taskId !== undefined) {
    if (typeof taskId !== 'string' || !UUID_RE.test(taskId)) return fail('That to-do no longer exists.')
    const todos = await listTasks({ spaceId: side.spaceId, planId, limit: 200 })
    if (!todos.some((t) => t.id === taskId)) return fail('That to-do no longer exists.')
    task = taskId
  }
  const res = await insertPlanComment({
    planId,
    taskId: task,
    spaceId: side.spaceId,
    authorProfileId: side.profileId,
    body: parsed.body,
  })
  if ('error' in res) return fail(res.error)
  await recordPlanActivity({ planId, actorProfileId: side.profileId, actorSpaceId: side.spaceId, kind: 'comment', summary: task ? 'Left a note on a to-do.' : 'Commented on the Plan.' })
  // A tag with @ reaches the person tagged, when they work the Plan (LIVE-2524). The tag is stored
  // by id first, then the notice goes; whoever was told by name is not told again below.
  const targets = await planMentionTargets({ planId, hostSpaceId: side.hostSpaceId, actorProfileId: side.profileId, profileIds: mentionedProfileIds(parsed.body) })
  await recordCommentMentions({ commentId: res.id, spaceId: side.spaceId, authorProfileId: side.profileId, profileIds: [...targets.keys()] })
  const told = await notifyPlanMentions({ planId, planTitle: side.planTitle, actorProfileId: side.profileId, taskId: task, body: parsed.body, targets , hostSpaceId: side.hostSpaceId })
  // The other team's editors, and the person a to-do was handed to, hear about it (LIVE-545).
  await notifyPlanMoment({ event: 'plan.comment', planId, planTitle: side.planTitle, hostSpaceId: side.hostSpaceId, authorSpaceId: side.spaceId, actorProfileId: side.profileId, taskId: task, body: parsed.body, skipProfileIds: told })
  return ok({ id: res.id })
}

/** The author takes back their own comment. The database marks the caller's own unremoved row and
 *  nothing else, so a stranger's id and a second press both come back as a refusal. */
export async function removePlanComment(slug: string, planId: string, commentId: string): Promise<ActionResult<void>> {
  const side = await planSide(slug, planId)
  if ('error' in side) return fail(side.error)
  if (typeof commentId !== 'string' || !UUID_RE.test(commentId)) return fail('That comment is already gone.')
  const marked = await removePlanCommentRow(commentId)
  if (!marked) return fail('Only the person who wrote a comment can take it back.')
  return ok()
}

// ── THE RECORD (PROG-CAL7 Together, LIVE-543) ────────────────────────────────────────────────────

/** The latest activity on the Plan, newest first, for either side of an accepted share. */
export async function listPlanActivity(slug: string, planId: string): Promise<ActionResult<PlanActivityView[]>> {
  const side = await planSide(slug, planId)
  if ('error' in side) return fail(side.error)
  const rows = await listPlanActivityRows(planId)
  const [actors, spaces] = await Promise.all([
    resolveCommentAuthors(rows.map((r) => r.actor_profile_id).filter((id): id is string => id !== null)),
    resolveCommentSpaces(rows.map((r) => r.actor_space_id)),
  ])
  return ok(
    latestActivity(
      rows.map((r) =>
        mapPlanActivityRow(
          r,
          {
            actorName: r.actor_profile_id ? (actors.get(r.actor_profile_id) ?? null) : null,
            spaceName: spaces.get(r.actor_space_id) ?? null,
          },
          side.profileId,
        ),
      ),
    ),
  )
}
