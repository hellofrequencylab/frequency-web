'use server'

import { revalidatePath } from 'next/cache'
import { getCallerProfile } from '@/lib/auth'
import { authorizeAction } from '@/lib/admin/guard'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { parseInput, uuid } from '@/lib/validation'
import { getClientPlanForDeal, openClientPlanForDeal, type ClientPlanRef } from '@/lib/crm/client-plan'
import { recordPlanActivity } from '@/lib/calendar/plan-activity-store'

// CLIENT PLAN doors on a pipeline deal (SCAN-1388). Kept out of ./actions.ts so the Pipeline's own
// writes and this link stay two small files. The gate is the same one every platform Pipeline write
// uses: the staff axis, Site Admins admitted (SCAN-1381).
async function requireCrm(): Promise<string> {
  const caller = await getCallerProfile()
  return (await authorizeAction(caller, 'admin')).id
}

/** The Client Plan this deal already has, or null. Read by the card when the deal page opens. */
export async function loadClientPlan(dealId: string): Promise<ActionResult<ClientPlanRef | null>> {
  await requireCrm()
  const id = parseInput(uuid, dealId)
  return ok(await getClientPlanForDeal(id))
}

/** Open this deal's Client Plan, starting it when it has none. Pressing twice lands on the same Plan. */
export async function openClientPlan(dealId: string): Promise<ActionResult<ClientPlanRef & { created: boolean }>> {
  const actorProfileId = await requireCrm()
  const id = parseInput(uuid, dealId)
  const res = await openClientPlanForDeal({ dealId: id, actorProfileId })
  if ('error' in res) return fail(res.error)
  const { spaceId, ...plan } = res.data
  if (plan.created) {
    // Best effort: the Plan's own record says where it came from. Never fails the open.
    await recordPlanActivity({
      planId: plan.planId,
      actorProfileId,
      actorSpaceId: spaceId,
      kind: 'field',
      summary: `Started "${plan.title}" from its deal on the Pipeline.`,
    })
    revalidatePath(`/admin/crm/pipeline/${id}`)
  }
  return ok(plan)
}
