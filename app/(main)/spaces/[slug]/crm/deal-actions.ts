'use server'

// THE CLIENT-CALLABLE WRITES for a Space deal page (SCAN-1407): /spaces/<slug>/crm/deals/<id>.
//
// A 'use server' module may export only async functions, so the implementations, their gate and their
// helpers live in lib/crm/space-deal-writes.ts. These wrappers re-expose them; the page binds the slug.
// Every one re-resolves the Space by slug, refuses a caller who cannot manage it or use its `crm`
// function (resolveStageManagerAccess, the gate moveSpaceDeal and createSpaceDeal run), and refuses a
// deal that is not this Space's, before it writes anything.

import {
  updateSpaceDeal as updateSpaceDealImpl,
  deleteSpaceDeal as deleteSpaceDealImpl,
  addSpaceDealActivity as addSpaceDealActivityImpl,
  toggleSpaceDealTask as toggleSpaceDealTaskImpl,
  deleteSpaceDealActivity as deleteSpaceDealActivityImpl,
  loadSpaceClientPlan as loadSpaceClientPlanImpl,
  openSpaceClientPlan as openSpaceClientPlanImpl,
  saveSpaceClientPlanRoles as saveSpaceClientPlanRolesImpl,
} from '@/lib/crm/space-deal-writes'
import type { ActionResult } from '@/lib/action-result'
import type { ClientPlanRef } from '@/lib/crm/client-plan'
import type { ClientPlanState } from '@/lib/crm/client-plan-template'
import type { RoleHolders } from '@/lib/calendar/playbooks'

/** Edit a Space deal's fields. */
// authz-ok: delegated to updateSpaceDeal in lib/crm/space-deal-writes.ts, which re-checks
// resolveStageManagerAccess (canManage + the crm function) and that the deal is this Space's; the
// update filters id AND space_id.
export async function updateSpaceDeal(
  slug: string,
  dealId: string,
  patch: { expectedUpdatedAt?: string; title?: string; contactName?: string | null; value?: number; expectedCloseDate?: string | null; ownerId?: string | null },
): Promise<ActionResult> {
  return updateSpaceDealImpl(slug, dealId, patch)
}

/** Delete a Space deal. */
// authz-ok: delegated to deleteSpaceDeal in lib/crm/space-deal-writes.ts (manage gate + the deal is
// this Space's; the delete filters id AND space_id).
export async function deleteSpaceDeal(slug: string, dealId: string): Promise<ActionResult> {
  return deleteSpaceDealImpl(slug, dealId)
}

/** Log an activity or add a to-do on a Space deal. */
// authz-ok: delegated to addSpaceDealActivity in lib/crm/space-deal-writes.ts (manage gate + the deal
// is this Space's; the row is stamped with the resolved space id, a holder must be on the team).
export async function addSpaceDealActivity(
  slug: string,
  input: {
    dealId: string
    kind: 'note' | 'call' | 'email' | 'meeting' | 'task'
    body: string
    dueAt?: string | null
    assigneeProfileId?: string | null
  },
): Promise<ActionResult> {
  return addSpaceDealActivityImpl(slug, input)
}

/** Tick a Space deal's to-do done, or open it again. */
// authz-ok: delegated to toggleSpaceDealTask in lib/crm/space-deal-writes.ts (manage gate + the deal
// is this Space's; the update filters id, deal_id AND space_id).
export async function toggleSpaceDealTask(slug: string, taskId: string, dealId: string, done: boolean): Promise<ActionResult> {
  return toggleSpaceDealTaskImpl(slug, taskId, dealId, done)
}

/** Remove one item from a Space deal's timeline. */
// authz-ok: delegated to deleteSpaceDealActivity in lib/crm/space-deal-writes.ts (manage gate + the
// deal is this Space's; both deletes filter id, deal_id AND space_id).
export async function deleteSpaceDealActivity(slug: string, activityId: string, dealId: string): Promise<ActionResult> {
  return deleteSpaceDealActivityImpl(slug, activityId, dealId)
}

/** What the client Plan card shows on a Space deal. */
// authz-ok: delegated to loadSpaceClientPlan in lib/crm/space-deal-writes.ts (manage gate + the deal
// is this Space's).
export async function loadSpaceClientPlan(slug: string, dealId: string): Promise<ActionResult<ClientPlanState>> {
  return loadSpaceClientPlanImpl(slug, dealId)
}

/** Open, or start, a Space deal's client Plan. */
// authz-ok: delegated to openSpaceClientPlan in lib/crm/space-deal-writes.ts (manage gate + the deal
// is this Space's before the Plan is started in the deal's own Space).
export async function openSpaceClientPlan(slug: string, dealId: string): Promise<ActionResult<ClientPlanRef>> {
  return openSpaceClientPlanImpl(slug, dealId)
}

/** Say who holds each role of the template this Space runs for a won deal. */
// authz-ok: delegated to saveSpaceClientPlanRoles in lib/crm/space-deal-writes.ts (manage gate + the
// deal is this Space's; a seat can only go to someone on the Space team or the caller).
export async function saveSpaceClientPlanRoles(slug: string, dealId: string, roleHolders: unknown): Promise<ActionResult<RoleHolders>> {
  return saveSpaceClientPlanRolesImpl(slug, dealId, roleHolders)
}
