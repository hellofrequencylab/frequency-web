'use server'

import { revalidatePath } from 'next/cache'
import { requireJanitorOnly } from '@/lib/admin/guard'
import { setPlatformSetting, STAFF_MFA_REQUIRED_KEY } from '@/lib/platform-flags'
import { z } from 'zod'
import { parseInput } from '@/lib/validation'

// Turn staff two-step codes on or off (platform_settings.staff_mfa_required, SEC-046). Janitor ALONE (LIVE-3842 keeps this
// one off Admin: it is the lock on every staff account, the Janitor's included). The row records who flipped it last (updated_by). Reversible.
export async function setStaffMfaRequired(required: boolean): Promise<void> {
  const { profileId } = await requireJanitorOnly()
  const { required: on } = parseInput(z.object({ required: z.boolean() }), { required })
  await setPlatformSetting(STAFF_MFA_REQUIRED_KEY, on ? 'true' : 'false', profileId)
  revalidatePath('/admin/roles')
}
