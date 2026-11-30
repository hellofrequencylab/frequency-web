'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/admin/guard'
import { setPlatformFlag } from '@/lib/platform-flags'
import { parseInput, z } from '@/lib/validation'

// Turn staff two-step codes on or off (platform_flags.staff_mfa_required, SEC-046). Janitor only, same
// gate as this page. Each flip is logged in platform_flag_events (who, when, old and new). Reversible.
export async function setStaffMfaRequired(required: boolean): Promise<void> {
  const { profileId } = await requireAdmin('janitor')
  const { required: on } = parseInput(z.object({ required: z.boolean() }), { required })
  await setPlatformFlag('staff_mfa_required', on, { changedBy: profileId, source: 'admin' })
  revalidatePath('/admin/roles')
}
