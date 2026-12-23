import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { isStaff, type WebRole } from '@/lib/core/roles'
import { loadRootSpaceId } from '@/lib/spaces/store'

// Which lane a code belongs to. A Space code also carries owner_profile_id and created_by, for scan
// credit, and keeps them after that person leaves the Space. So neither column says who may edit it: a
// code in a Space is edited through that Space's role check (code-details-actions, space-codes) only.

/** True for a personal or platform code: no Space, or the root Space (the insert trigger files a code with
 *  no Space there). FAIL-CLOSED: when the root Space cannot be read, a code with a Space is not personal. */
export async function isPersonalScope(spaceId: string | null | undefined): Promise<boolean> {
  if (!spaceId) return spaceId === null
  const root = await loadRootSpaceId()
  return !!root && root === spaceId
}

/** May this operator act on this code from the platform QR Studio? Staff may, on any code. A community
 *  host passes that studio's gate too, but holds no role in someone else's Space, so for a host the code
 *  has to be a platform one. */
export async function operatorMayEditCode(
  codeId: string,
  operator: { webRole: WebRole; staffRole: unknown },
): Promise<boolean> {
  if (isStaff(operator.webRole) || operator.staffRole) return true
  const { data } = await createAdminClient().from('qr_codes').select('space_id').eq('id', codeId).maybeSingle()
  return !!data && (await isPersonalScope(data.space_id))
}
