'use server'

// "NOT NOW" ON A MOMENT (EMAIL-158, screens S1 / S1b). Remembers, or forgets on Undo, one moment the owner set
// aside, on one key of the Space's preferences (patchSpacePreferences sets that key in place, nothing else on
// the blob changes). Gated on the switch and on the caller being able to edit this Space. Sends nothing.

import { revalidatePath } from 'next/cache'
import { getMyProfileId } from '@/lib/auth'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { envFlag } from '@/lib/env/string'
import { getSpaceById, patchSpacePreferences } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { notNowPatch, readNotNow } from '@/lib/spaces/email-moments-core'

export async function setMomentNotNow(spaceId: string, slug: string, key: string, notNow: boolean): Promise<ActionResult> {
  if (!envFlag('EMAIL_MOMENTS_ENABLED')) return fail('Moments are not on yet.')
  if (typeof key !== 'string' || !/^event:[0-9a-f-]{36}$/.test(key)) return fail('That moment is gone. Refresh the page.')
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in first.')
  const space = await getSpaceById(spaceId)
  if (!space) return fail('Space not found.')
  const caps = await getSpaceCapabilities(space, profileId, { freshMembership: true })
  if (!caps.canEditProfile) return fail('You cannot change this space.')
  const saved = await patchSpacePreferences(spaceId, notNowPatch(readNotNow(space.preferences), key, notNow))
  if (!saved) return fail('Could not save that. Try again.')
  revalidatePath(`/spaces/${slug}/settings/email`)
  return ok()
}
