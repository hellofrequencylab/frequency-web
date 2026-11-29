// THE CLIENT PLAN CARD'S READS (SCAN-1388, SCAN-1389), shared by the Console deal page
// (app/(main)/admin/crm/client-plan-actions.ts) and a Space deal page (lib/crm/space-deal-writes.ts,
// SCAN-1407). No 'use server' and no gate here: each caller checks its own gate first, then asks.

import { getWonFramework } from '@/lib/crm/frameworks'
import type { ClientPlanRef } from '@/lib/crm/client-plan'
import { FRAMEWORK_ROLES, type FrameworkRole, type RoleHolders } from '@/lib/calendar/playbooks'
import { listSpaceTeam } from '@/lib/spaces/membership'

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
  framework: ClientPlanFramework | null
}

/** The won-deal framework a Space runs, shaped for the card. Null when the Space has none. */
export async function clientPlanFramework(
  spaceId: string,
  caller: { id: string; name: string },
): Promise<ClientPlanFramework | null> {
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

/** Keep only the seats given to someone the card offered: the Space team, or the person saving. */
export async function cleanRoleHolders(spaceId: string, callerId: string, raw: unknown): Promise<RoleHolders> {
  const allowed = new Set([...(await listSpaceTeam(spaceId)).map((p) => p.profileId), callerId])
  const holders = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const clean: RoleHolders = {}
  for (const role of FRAMEWORK_ROLES) {
    const v = holders[role]
    if (typeof v === 'string' && allowed.has(v)) clean[role] = v
  }
  return clean
}
