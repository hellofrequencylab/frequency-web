import 'server-only'

// Who may edit Frequency's subscriber series (nurture_*): staff, or a teammate with marketing write access. The same
// axis as /admin/marketing/nurture's actions; read by the Email app before it lists or opens a series (EMAIL-203).

import { getCallerProfile } from '@/lib/auth'
import { isStaff } from '@/lib/core/roles'
import { getStaffMember, staffCan } from '@/lib/staff'

export async function canEditNurture(): Promise<boolean> {
  const me = await getCallerProfile()
  if (!me) return false
  if (isStaff(me.webRole)) return true
  const staff = await getStaffMember().catch(() => null)
  return !!staff && staffCan(staff.role, 'marketing', 'write')
}
