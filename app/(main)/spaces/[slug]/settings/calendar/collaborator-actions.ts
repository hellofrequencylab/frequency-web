'use server'

import { revalidatePath } from 'next/cache'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { recordPlanActivity } from '@/lib/calendar/plan-activity-store'
import { getSpacePlan, listPlansSharedWith, listSharedPlanIds } from '@/lib/calendar/plans-store'
import { listPlanMemberIds, setPlanMember } from '@/lib/calendar/plan-members-store'
import { notifyPlanMoment } from '@/lib/calendar/plan-notify'
import { assigneeChoicesForPlan } from '@/lib/calendar/shared-tasks'
import type { AssigneeChoice } from '@/lib/calendar/shared-tasks-core'

// COLLABORATORS ON A PROJECT (SCAN-1411, ADR-2001), the server half. Same gate as task-actions.ts:
// the caller edits THIS Space and its `events` function is on. The people offered are the same
// two-team list a to-do is handed from (assigneeChoicesForPlan), never a free profile id from the
// browser. The table's own RLS (20270346710000) is the second lock: the host writes, a guest reads.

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

/** The host Space of a project this Space owns or holds an accepted share of, else null. */
async function reachablePlanHost(spaceId: string, planId: string): Promise<string | null> {
  const own = await getSpacePlan(spaceId, planId)
  if (own) return own.spaceId
  if (!(await listSharedPlanIds(spaceId)).includes(planId)) return null
  return (await listPlansSharedWith(spaceId)).find((p) => p.id === planId)?.spaceId ?? null
}

/** The people on a project, the people who could be, and whether this team may change the list. */
export async function listPlanCollaborators(
  slug: string,
  planId: string,
): Promise<ActionResult<{ members: AssigneeChoice[]; choices: AssigneeChoice[]; canEdit: boolean }>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this Space.')
  if (typeof planId !== 'string' || !UUID_RE.test(planId)) return fail('That project no longer exists.')
  const host = await reachablePlanHost(editor.spaceId, planId)
  if (!host) return fail('That project no longer exists.')
  const [ids, choices] = await Promise.all([listPlanMemberIds(planId), assigneeChoicesForPlan(planId, host)])
  const byId = new Map(choices.map((c) => [c.value, c]))
  // Someone who has since left both teams still shows, so the list never hides who was on it.
  const members = ids.map((id) => byId.get(id) ?? { value: id, label: 'A past teammate' })
  return ok({ members, choices, canEdit: host === editor.spaceId })
}

/** Put a person on a project, or take them off. Only the team that runs the project writes, and the
 *  project's record says who was added or taken off. */
export async function setPlanCollaborator(slug: string, planId: string, rawProfileId: unknown, on: boolean): Promise<ActionResult<void>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this Space.')
  if (typeof planId !== 'string' || !UUID_RE.test(planId)) return fail('That project no longer exists.')
  if (typeof rawProfileId !== 'string' || !UUID_RE.test(rawProfileId)) return fail('Pick someone from the list.')
  const plan = await getSpacePlan(editor.spaceId, planId)
  if (!plan) return fail('Only the team that runs this project can change who is on it.')
  const choice = (await assigneeChoicesForPlan(planId, editor.spaceId)).find((c) => c.value === rawProfileId)
  if (on && !choice) return fail('Pick someone on the team.')
  // Already on it: a second press tells nobody again (SCAN-1416).
  const wasOn = on ? (await listPlanMemberIds(planId)).includes(rawProfileId) : false
  if (!(await setPlanMember(planId, rawProfileId, on === true, editor.profileId))) return fail('That could not be saved. Try again in a moment.')
  const name = choice?.label ?? 'A past teammate'
  await recordPlanActivity({
    planId,
    actorProfileId: editor.profileId,
    actorSpaceId: editor.spaceId,
    kind: 'field',
    summary: on ? `Added ${name} to the project` : `Took ${name} off the project`,
  })
  // The person put on the project hears about it, with a link that opens it (SCAN-1416).
  if (on && !wasOn) await notifyPlanMoment({ event: 'plan.member', planId, planTitle: plan.title, hostSpaceId: editor.spaceId, actorProfileId: editor.profileId, memberProfileId: rawProfileId })
  revalidatePath(`/spaces/${slug}/settings/plans`)
  return ok()
}
