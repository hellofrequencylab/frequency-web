'use server'

import { revalidatePath } from 'next/cache'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { spaceFunctionAccessLive } from '@/lib/spaces/function-access'
import { fail, isError, ok, type ActionResult } from '@/lib/action-result'
import { recordPlanActivity } from '@/lib/calendar/plan-activity-store'
import { notifyPlanMoment } from '@/lib/calendar/plan-notify'
import { getSpacePlan, updateSpacePlan } from '@/lib/calendar/plans-store'
import { assigneeChoicesForPlan } from '@/lib/calendar/shared-tasks'
import { getDeal, getSpaceTasks, getStages } from '@/lib/crm/pipeline'
import { createSpaceDeal, resolveStageManagerAccess } from '@/lib/crm/stages'
import { dealIdsByPlan } from '@/lib/crm/client-plan'
import { dealHref } from '@/lib/crm/deal-href'
import { projectDeals, type ProjectDeal } from '@/lib/crm/project-deals'
import { normalizeHoldUntil } from '@/lib/calendar/plans'
import { categoryTarget, PROJECT_CATEGORIES } from '@/lib/calendar/plans-place'
import { PROJECT_STATUSES, PROJECT_STATUS_LABELS, type ProjectStatus } from '@/lib/calendar/project-status'
import { maySetProjectVisibility, type ProjectVisibility } from '@/lib/calendar/project-privacy'
import { cleanLabels } from '@/lib/work-views/labels'

// A PROJECT'S OWNER AND ITS DEAL (owner 2026-12-01: "roll everything into Projects. Deals are just a thing
// you can do with Projects"; ADR-2001). The server half of the drawer's Owner picker and Deal section. Same
// gate as the other drawer actions: the caller edits THIS Space with its `events` function on, and the
// project is this Space's own (getSpacePlan on the caller session). A deal write also needs the pipeline's
// own gate, which createSpaceDeal re-checks; the deal rows stay in crm_deals, linked by space_plans.deal_id.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DENIED = 'You do not have access to this Space.'
const GONE = 'That project no longer exists.'

async function resolveProjectEditor(slug: string, planId: string) {
  if (typeof slug !== 'string' || typeof planId !== 'string' || !UUID_RE.test(planId)) return null
  const caller = await getCallerProfile()
  if (!caller?.id) return null
  const space = await getVisibleSpaceBySlug(slug, caller.id)
  if (!space) return null
  const caps = await getSpaceCapabilities(space, caller.id, { freshMembership: true })
  if (!caps.canEditProfile || !spaceFunctionAccess(space, 'events', caps.role)) return null
  const plan = await getSpacePlan(space.id, planId)
  if (!plan) return null
  return { space, caps, plan, profileId: caller.id }
}

/** What the drawer's Deal section draws: nothing where the Space has no pipeline, else the project's deal
 *  (or null when it has none yet) and whether this person may change it. */
export async function loadProjectDeal(
  slug: string,
  planId: string,
): Promise<ActionResult<{ available: boolean; deal: ProjectDeal | null; stages: { id: string; name: string; kind: string }[]; canEdit: boolean }>> {
  const editor = await resolveProjectEditor(slug, planId)
  if (!editor) return fail(DENIED)
  const { space, caps } = editor
  const none = { available: false, deal: null, stages: [], canEdit: false }
  if (!(await spaceFunctionAccessLive(space, 'crm', caps.role, space.plan))) return ok(none)
  const stages = await getStages(space.id)
  if (stages.length === 0) return ok(none)
  const canEdit = (await resolveStageManagerAccess(slug)) !== null
  const dealId = (await dealIdsByPlan(space.id))[planId] ?? null
  const row = dealId ? await getDeal(dealId, space.id) : null
  const rootId = space.type === 'root' ? space.id : null
  const deal = row ? (projectDeals([row], await getSpaceTasks(space.id), (id) => dealHref(id, space, rootId))[0] ?? null) : null
  return ok({ available: true, deal, stages: stages.map((s) => ({ id: s.id, name: s.name, kind: s.kind })), canEdit })
}

/** Turn this project into a deal: a deal in this Space's pipeline, titled like the project, linked to it.
 *  A project that already has its deal just hands that one back. */
export async function makeProjectADeal(slug: string, planId: string): Promise<ActionResult<{ dealId: string }>> {
  const editor = await resolveProjectEditor(slug, planId)
  if (!editor) return fail(DENIED)
  const existing = (await dealIdsByPlan(editor.space.id))[planId]
  if (existing) return ok({ dealId: existing })
  const created = await createSpaceDeal(slug, { title: editor.plan.title })
  if (isError(created)) return fail(created.error)
  // A project that carries a deal is a Deal (its category, owner 2026-12-02), so the type follows the link.
  const linked = await updateSpacePlan(editor.space.id, planId, { deal_id: created.data.id, target_kind: 'client' })
  if ('error' in linked) return fail('The deal was added, but it could not be linked to this project. Try again.')
  await recordPlanActivity({
    planId,
    actorProfileId: editor.profileId,
    actorSpaceId: editor.space.id,
    kind: 'field',
    summary: 'Made this project a deal.',
  })
  revalidatePath(`/spaces/${slug}/settings/plans`)
  return ok({ dealId: created.data.id })
}

/** Move a project to a category: To Do, Events or Deals (owner 2026-12-02: "I need to be able to categorize
 *  each project"). The category is the project's stored type folded onto the chips (categoryTarget), so the
 *  chips, the List's groups and the drawer all read the one column. A project leaving Deals steps off its
 *  client stage onto Plan; one moving into Deals gets its deal where the Space runs a pipeline (best effort:
 *  a Space with no pipeline still files it under Deals). */
export async function setProjectCategory(slug: string, planId: string, rawCategory: unknown): Promise<ActionResult<{ targetKind: string }>> {
  const editor = await resolveProjectEditor(slug, planId)
  if (!editor) return fail(DENIED)
  const category = typeof rawCategory === 'string' ? rawCategory : ''
  const next = categoryTarget(category, editor.plan.targetKind)
  if (!next) return fail('Pick To Do, Events or Deals.')
  if (next === editor.plan.targetKind) return ok({ targetKind: next })
  // A Deal's stored stage is a client stage (Setup, Launch...), which means nothing off a deal.
  const leavingDeals = editor.plan.targetKind === 'client'
  const moved = await updateSpacePlan(editor.space.id, planId, { target_kind: next, ...(leavingDeals ? { stage: 'plan' as const } : {}) })
  if ('error' in moved) return fail('The category could not be changed. Try again.')
  if (next === 'client' && !(await dealIdsByPlan(editor.space.id))[planId]) await makeProjectADeal(slug, planId).catch(() => null)
  await recordPlanActivity({
    planId,
    actorProfileId: editor.profileId,
    actorSpaceId: editor.space.id,
    kind: 'field',
    summary: `Moved this project to ${PROJECT_CATEGORIES.find((c) => c.key === category)?.label ?? category}.`,
  })
  revalidatePath(`/spaces/${slug}/settings/plans`)
  return ok({ targetKind: next })
}

/** Hand the project to someone on the team, or to nobody. Only the people a to-do can go to are offered. */
export async function setProjectOwner(slug: string, planId: string, rawProfileId: unknown): Promise<ActionResult<void>> {
  const editor = await resolveProjectEditor(slug, planId)
  if (!editor) return fail(DENIED)
  // EVERY PROJECT HAS AN OWNER (owner 2026-12-01 card: "Owner required, date nudged"). A project is handed
  // to someone else, never left with nobody.
  if (rawProfileId === null || rawProfileId === '') return fail('Every project has an owner. Hand it to someone else instead.')
  let owner: string | null = null
  let name = 'nobody'
  if (rawProfileId !== null && rawProfileId !== '') {
    if (typeof rawProfileId !== 'string' || !UUID_RE.test(rawProfileId)) return fail('Pick someone from the list.')
    const choice = (await assigneeChoicesForPlan(planId, editor.space.id)).find((c) => c.value === rawProfileId)
    if (!choice) return fail('Pick someone on the team.')
    owner = choice.value
    name = choice.label
  }
  const res = await updateSpacePlan(editor.space.id, planId, { owner_profile_id: owner })
  if ('error' in res) return fail(GONE)
  await recordPlanActivity({
    planId,
    actorProfileId: editor.profileId,
    actorSpaceId: editor.space.id,
    kind: 'field',
    summary: owner ? `Made ${name} the owner.` : 'Took the owner off.',
  })
  // The new owner hears about it at once (owner ruling 2026-12-01: tags and hand-overs at once). Never
  // throws, and skips the person who made themself the owner.
  if (owner && owner !== editor.plan.ownerProfileId) {
    await notifyPlanMoment({
      event: 'plan.owner',
      planId,
      planTitle: editor.plan.title,
      hostSpaceId: editor.space.id,
      actorProfileId: editor.profileId,
      ownerProfileId: owner,
    })
  }
  revalidatePath(`/spaces/${slug}/settings/plans`)
  return ok()
}

/** The project's start day, due day and status (owner 2026-12-01 23:01Z: Active, Deferred or Done, plus an
 *  automatic Overdue that is never stored; LIVE-2652). Empty clears a day. */
export async function setProjectSchedule(
  slug: string,
  planId: string,
  raw: { startOn?: unknown; dueOn?: unknown; status?: unknown },
): Promise<ActionResult<void>> {
  const editor = await resolveProjectEditor(slug, planId)
  if (!editor) return fail(DENIED)
  const day = (v: unknown): { ok: string | null } | null => {
    if (v === null || v === undefined || v === '') return { ok: null }
    const d = normalizeHoldUntil(v)
    return d ? { ok: d } : null
  }
  const start = day(raw.startOn)
  const due = day(raw.dueOn)
  if (!start || !due) return fail('Pick a real day.')
  if (start.ok && due.ok && start.ok > due.ok) return fail('The start day comes before the due day.')
  if (!PROJECT_STATUSES.includes(raw.status as ProjectStatus)) return fail('Pick a status from the list.')
  const status = raw.status as ProjectStatus
  const before = editor.plan
  // A project put away (archived) comes back to the board when it is set Active or Done (LIVE-2653).
  const unarchive = before.archivedAt && status !== 'deferred' ? { archived_at: null } : {}
  const res = await updateSpacePlan(editor.space.id, planId, { start_on: start.ok, due_on: due.ok, status, ...unarchive })
  if ('error' in res) return fail(GONE)
  const changed: string[] = []
  if ((before.startOn ?? null) !== start.ok) changed.push(start.ok ? `start to ${start.ok}` : 'start cleared')
  if ((before.dueOn ?? null) !== due.ok) changed.push(due.ok ? `due to ${due.ok}` : 'due day cleared')
  if ((before.status ?? 'active') !== status) changed.push(`status to ${PROJECT_STATUS_LABELS[status]}`)
  if (changed.length) {
    await recordPlanActivity({
      planId,
      actorProfileId: editor.profileId,
      actorSpaceId: editor.space.id,
      kind: 'field',
      summary: `Set ${changed.join(', ')}.`,
    })
  }
  revalidatePath(`/spaces/${slug}/settings/plans`)
  revalidatePath(`/spaces/${slug}/settings/calendar`)
  return ok()
}

/** Set a project's status from its board card (owner 2026-12-01 23:01Z: Active, Deferred or Done;
 *  LIVE-2653). A project put away (archived) comes back when it is set Active or Done. */
export async function setProjectStatus(slug: string, planId: string, raw: unknown): Promise<ActionResult<void>> {
  const editor = await resolveProjectEditor(slug, planId)
  if (!editor) return fail(DENIED)
  if (!PROJECT_STATUSES.includes(raw as ProjectStatus)) return fail('Pick a status from the list.')
  const status = raw as ProjectStatus
  const before = editor.plan
  const unarchive = before.archivedAt && status !== 'deferred' ? { archived_at: null } : {}
  const res = await updateSpacePlan(editor.space.id, planId, { status, ...unarchive })
  if ('error' in res) return fail(GONE)
  if ((before.status ?? 'active') !== status || unarchive.archived_at === null) {
    await recordPlanActivity({
      planId,
      actorProfileId: editor.profileId,
      actorSpaceId: editor.space.id,
      kind: 'field',
      summary: `Set status to ${PROJECT_STATUS_LABELS[status]}.`,
    })
  }
  revalidatePath(`/spaces/${slug}/settings/plans`)
  revalidatePath(`/spaces/${slug}/settings/calendar`)
  return ok()
}

/** Set a project's labels (owner 2026-12-15: fixed fields plus Labels). The write runs on the caller's
 *  own session, so the project's row policy is the lock. */
export async function setProjectLabels(slug: string, planId: string, rawLabels: unknown): Promise<ActionResult<{ labels: string[] }>> {
  const editor = await resolveProjectEditor(slug, planId)
  if (!editor) return fail(DENIED)
  const labels = cleanLabels(rawLabels)
  const res = await updateSpacePlan(editor.space.id, planId, { labels })
  if ('error' in res) return fail(GONE)
  const before = (editor.plan.labels ?? []).join(', ')
  if (before !== labels.join(', ')) {
    await recordPlanActivity({
      planId,
      actorProfileId: editor.profileId,
      actorSpaceId: editor.space.id,
      kind: 'field',
      summary: labels.length ? `Set labels to ${labels.join(', ')}.` : 'Cleared the labels.',
    })
  }
  revalidatePath(`/spaces/${slug}/settings/plans`)
  return ok({ labels })
}

/** Make a project Private or hand it back to the Team (Projects redesign build brief, step 6). A Space
 *  Admin or the project's owner may; any other Editor is refused, because hiding a project they do not own
 *  could lock them out of it. The write runs on the caller's own session, so the row policy is the lock. */
export async function setProjectVisibility(slug: string, planId: string, makePrivate: unknown): Promise<ActionResult<{ visibility: ProjectVisibility }>> {
  const editor = await resolveProjectEditor(slug, planId)
  if (!editor) return fail(DENIED)
  if (!maySetProjectVisibility({ isAdmin: editor.caps.isAdmin, viewerId: editor.profileId, ownerId: editor.plan.ownerProfileId })) {
    return fail('Only the owner of this project or a Space Admin can change who sees it.')
  }
  const visibility: ProjectVisibility = makePrivate === true ? 'private' : 'team'
  if ((editor.plan.visibility ?? 'team') === visibility) return ok({ visibility })
  const res = await updateSpacePlan(editor.space.id, planId, { visibility })
  if ('error' in res) return fail(GONE)
  await recordPlanActivity({
    planId,
    actorProfileId: editor.profileId,
    actorSpaceId: editor.space.id,
    kind: 'field',
    summary: visibility === 'private' ? 'Made this project private.' : 'Opened this project to the team.',
  })
  revalidatePath(`/spaces/${slug}/settings/plans`)
  return ok({ visibility })
}
