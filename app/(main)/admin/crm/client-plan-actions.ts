'use server'

import { revalidatePath } from 'next/cache'
import { getCallerProfile } from '@/lib/auth'
import { authorizeAction } from '@/lib/admin/guard'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { parseInput, uuid, z } from '@/lib/validation'
import { getClientPlanForDeal, type ClientPlanRef } from '@/lib/crm/client-plan'
import { dealSpaceId, getWonFramework, saveFrameworkRoleHolders, startFrameworkForDeal } from '@/lib/crm/frameworks'
import { FRAMEWORK_ROLES, type FrameworkRole, type RoleHolders } from '@/lib/calendar/playbooks'
import { listSpaceTeam } from '@/lib/spaces/membership'
import { recordPlanActivity } from '@/lib/calendar/plan-activity-store'

// CLIENT PLAN doors on a pipeline deal (SCAN-1388, SCAN-1389). Kept out of ./actions.ts so the
// Pipeline's own writes and this link stay two small files. The gate is the same one every platform
// Pipeline write uses: the staff axis, Site Admins admitted (SCAN-1381).
async function requireCrm(): Promise<{ id: string; name: string }> {
  const caller = await getCallerProfile()
  const authed = await authorizeAction(caller, 'admin')
  // The caller profile carries no display name; the picker shows the person pressing as "You".
  return { id: authed.id, name: 'You' }
}

/** The framework a deal's Client Plan is filled from, as the card shows it. */
export interface ClientPlanFramework {
  id: string
  title: string
  /** How many to-dos each role holds, so the card can say what a seat carries. */
  stepsByRole: Record<FrameworkRole, number>
  stepCount: number
  roleHolders: RoleHolders
  /** The people a role can be given to: the deal's Space team, and whoever is looking. */
  people: { profileId: string; name: string }[]
}

export interface ClientPlanState {
  plan: ClientPlanRef | null
  template: ClientPlanFramework | null
}

async function frameworkFor(dealId: string, caller: { id: string; name: string }): Promise<ClientPlanFramework | null> {
  const spaceId = await dealSpaceId(dealId)
  if (!spaceId) return null
  const [framework, team] = await Promise.all([getWonFramework(spaceId, caller.id), listSpaceTeam(spaceId)])
  if (!framework) return null
  const people = team.some((p) => p.profileId === caller.id) ? team : [...team, { profileId: caller.id, name: caller.name }]
  const stepsByRole = Object.fromEntries(
    FRAMEWORK_ROLES.map((role) => [role, framework.steps.filter((s) => s.role === role).length]),
  ) as Record<FrameworkRole, number>
  return {
    id: framework.id,
    title: framework.title,
    stepsByRole,
    stepCount: framework.steps.length,
    roleHolders: framework.roleHolders,
    people,
  }
}

/** What the Client Plan card shows when the deal page opens: the Plan (if any) and the framework. */
export async function loadClientPlan(dealId: string): Promise<ActionResult<ClientPlanState>> {
  const caller = await requireCrm()
  const id = parseInput(uuid, dealId)
  const [plan, framework] = await Promise.all([getClientPlanForDeal(id), frameworkFor(id, caller)])
  return ok({ plan, template: framework })
}

/** Open this deal's Client Plan, starting it from the framework when it has none. Pressing twice
 *  lands on the same Plan and never doubles its to-dos. */
export async function openClientPlan(
  dealId: string,
): Promise<ActionResult<ClientPlanRef & { created: boolean; framework: string | null; todosAdded: number }>> {
  const caller = await requireCrm()
  const id = parseInput(uuid, dealId)
  const res = await startFrameworkForDeal({ dealId: id, actorProfileId: caller.id })
  if ('error' in res) return fail(res.error)
  const { spaceId, ...plan } = res.data
  if (plan.created) {
    // Best effort: the Plan's own record says where it came from. Never fails the open.
    await recordPlanActivity({
      planId: plan.planId,
      actorProfileId: caller.id,
      actorSpaceId: spaceId,
      kind: 'field',
      summary:
        plan.framework && plan.todosAdded > 0
          ? `Started "${plan.title}" from its deal with the ${plan.framework} template (${plan.todosAdded} to-dos).`
          : `Started "${plan.title}" from its deal on the Pipeline.`,
    })
    revalidatePath(`/admin/crm/pipeline/${id}`)
  }
  return ok(plan)
}

const HOLDERS = z.object({
  sales: uuid.nullable().optional(),
  setup: uuid.nullable().optional(),
  success: uuid.nullable().optional(),
})

/** Say who sits in each role of the framework this deal's Space runs. Future Client Plans use it;
 *  to-dos already written keep their holder. */
export async function saveClientPlanRoles(dealId: string, roleHolders: unknown): Promise<ActionResult<RoleHolders>> {
  const caller = await requireCrm()
  const id = parseInput(uuid, dealId)
  const holders = parseInput(HOLDERS, roleHolders)
  const spaceId = await dealSpaceId(id)
  if (!spaceId) return fail('That deal no longer exists.')
  const framework = await getWonFramework(spaceId, caller.id)
  if (!framework) return fail('This Space has no template yet.')
  // Only someone the card offered can be given a seat: the Space team, or the person saving.
  const allowed = new Set([...(await listSpaceTeam(spaceId)).map((p) => p.profileId), caller.id])
  const clean: RoleHolders = {}
  for (const role of FRAMEWORK_ROLES) {
    const v = holders[role]
    if (typeof v === 'string' && allowed.has(v)) clean[role] = v
  }
  const res = await saveFrameworkRoleHolders({ frameworkId: framework.id, spaceId, roleHolders: clean })
  if ('error' in res) return fail(res.error)
  return ok(res.data)
}
