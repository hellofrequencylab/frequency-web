'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/admin/guard'
import { huntSwitchOn } from '@/lib/hunts/flags'
import { answerListing } from '@/lib/hunts/moderation-store'

const UUID = /^[0-9a-f-]{36}$/i

/** LIVE-4806: put one edition of a public Trail on the list, or keep it off. Frequency staff only. */
export async function answerListingAction(formData: FormData): Promise<void> {
  if (!huntSwitchOn('authoring')) return
  const { profileId } = await requireAdmin('admin', { staff: 'community' })
  const huntId = String(formData.get('huntId') ?? '')
  const versionId = String(formData.get('versionId') ?? '')
  const answer = String(formData.get('answer') ?? '')
  if (!UUID.test(huntId) || !UUID.test(versionId) || (answer !== 'list' && answer !== 'keep_off')) return
  await answerListing(profileId, { huntId, versionId, list: answer === 'list' })
  revalidatePath('/hunts/moderation')
  revalidatePath('/play')
}
