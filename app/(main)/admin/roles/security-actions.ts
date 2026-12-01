'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/admin/guard'
import { setPlatformSetting, STAFF_MFA_REQUIRED_KEY } from '@/lib/platform-flags'
import { parseInput, z } from '@/lib/validation'

// Turn staff two-step codes on or off (platform_settings.staff_mfa_required, SEC-046). Janitor only, same
// gate as this page. The row records who flipped it last (updated_by). Reversible.
export async function setStaffMfaRequired(required: boolean): Promise<void> {
  const { profileId } = await requireAdmin('janitor')
  const { required: on } = parseInput(z.object({ required: z.boolean() }), { required })
  await setPlatformSetting(STAFF_MFA_REQUIRED_KEY, on ? 'true' : 'false', profileId)
  revalidatePath('/admin/roles')
}
