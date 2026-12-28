// SEC-080 (owner 2026-12-28, ADR-2050): a Site Admin follows the Roles grid on every role key.
//
// The Janitor (web_role 'janitor') and a team Owner keep the unconditional keys. Everyone else,
// a Site Admin included, may grant or change roles only while the saved Roles grid gives their
// staff role write on the 'roles' domain. A Site Admin with no team_members row is read as the
// staff 'admin' role, the tier web_role 'admin' stands for (ADR-223). The grid is read strictly:
// a failed read refuses, so a saved denial can never be skipped by an outage.

import { getStaffMember } from '@/lib/staff'
import { readCapabilityOverrides } from '@/lib/permissions'
import { isJanitorOnly, type WebRole } from '@/lib/core/roles'
import { staffCan, type CapabilityOverrides, type StaffRole } from '@/lib/core/staff-roles'

/** Pure decision: may this caller write roles? `overrides` null = the grid could not be read. */
export function decideRolesWrite(input: {
  webRole: WebRole
  staffRole: StaffRole | null
  overrides: CapabilityOverrides | null
}): boolean {
  if (isJanitorOnly(input.webRole) || input.staffRole === 'owner') return true
  const role: StaffRole | null = input.staffRole ?? (input.webRole === 'admin' ? 'admin' : null)
  if (!role) return false
  if (input.overrides === null) return false
  return staffCan(role, 'roles', 'write', input.overrides)
}

/** The caller's own role-key check, against the live grid. */
export async function callerMayWriteRoles(caller: { webRole: WebRole } | null): Promise<boolean> {
  if (!caller) return false
  const staff = await getStaffMember().catch(() => null)
  const staffRole = staff?.role ?? null
  if (isJanitorOnly(caller.webRole) || staffRole === 'owner') return true
  const overrides = await readCapabilityOverrides().catch(() => null)
  return decideRolesWrite({ webRole: caller.webRole, staffRole, overrides })
}
