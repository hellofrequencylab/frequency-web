'use server'

import { revalidatePath } from 'next/cache'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { spaceFunctionAccessLive } from '@/lib/spaces/function-access'
import { fail, isError, ok, type ActionResult } from '@/lib/action-result'
import { recordPlanActivity } from '@/lib/calendar/plan-activity-store'
import { getSpacePlan, updateSpacePlan } from '@/lib/calendar/plans-store'
import { assigneeChoicesForPlan } from '@/lib/calendar/shared-tasks'
import { getDeal, getSpaceTasks, getStages } from '@/lib/crm/pipeline'
import { createSpaceDeal, resolveStageManagerAccess } from '@/lib/crm/stages'
import { dealIdsByPlan } from '@/lib/crm/client-plan'
import { dealHref } from '@/lib/crm/deal-href'
import { projectDeals, type ProjectDeal } from '@/lib/crm/project-deals'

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
  const caps = await getSpaceCapabilities(space, caller.id)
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
): Promise<ActionResult<{ available: boolean; deal: ProjectDeal | null; stages: { id: string; name: string }[]; canEdit: boolean }>> {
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
  return ok({ available: true, deal, stages: stages.map((s) => ({ id: s.id, name: s.name })), canEdit })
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
  const linked = await updateSpacePlan(editor.space.id, planId, { deal_id: created.data.id })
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

/** Hand the project to someone on the team, or to nobody. Only the people a to-do can go to are offered. */
export async function setProjectOwner(slug: string, planId: string, rawProfileId: unknown): Promise<ActionResult<void>> {
  const editor = await resolveProjectEditor(slug, planId)
  if (!editor) return fail(DENIED)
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
  revalidatePath(`/spaces/${slug}/settings/plans`)
  return ok()
}
