'use server'

// CHANGE A SPACE'S HANDLE (LIVE-3145). The one write behind the Handle card in the Space console. A Space admin
// (the owner, an admin member, or Frequency staff) picks a new handle; it must pass the shape and reserved-word
// rules (lib/spaces/handle-rules.ts), and be free: no Space holds it now and it is no other Space's old handle.
// rename_space_slug does the change in one transaction and remembers the old handle, so /spaces/<old>,
// /spaces/<old>/spotlight and <old>.frequencylocal.com keep sending people to the Space (lib/spaces/slug-history.ts).

import { revalidatePath } from 'next/cache'
import { getMyProfileId } from '@/lib/auth'
import { getSpaceById, isSpaceSlugTaken } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { checkNewHandle } from '@/lib/spaces/handle-rules'
import { renameSpaceSlug, spaceHoldingOldSlug } from '@/lib/spaces/slug-history'
import { refreshSite } from '@/lib/sites/site-cache'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { log } from '@/lib/log'

export async function changeSpaceHandle(spaceId: string, rawHandle: string): Promise<ActionResult<{ slug: string }>> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to change this handle.')

  const space = await getSpaceById(spaceId)
  if (!space) return fail('Space not found.')

  const caps = await getSpaceCapabilities(space, profileId)
  if (!caps.isAdmin) return fail('Only the owner or an admin of this Space can change its handle.')

  const check = checkNewHandle(String(rawHandle ?? ''), space.slug)
  if (!check.ok) return fail(check.error)
  const next = check.handle

  const [taken, holder] = await Promise.all([isSpaceSlugTaken(next), spaceHoldingOldSlug(next)])
  if (taken === null) return fail('Could not check that handle. Try again in a moment.')
  if (taken || (holder && holder !== space.id)) return fail('That handle is taken. Try another.')

  const error = await renameSpaceSlug(space.id, next, profileId)
  if (error) {
    if (error.code === '23505') return fail('That handle is taken. Try another.')
    if (error.code === '22023') return fail('Use 2 to 40 lowercase letters and numbers. Hyphens can go between them.')
    log.error('space.handle.rename_failed', { spaceId: space.id, code: error.code ?? null })
    return fail('Could not change the handle. Try again.')
  }

  // Both addresses re-render: the old one now forwards, the new one is the Space.
  for (const slug of [space.slug, next]) {
    revalidatePath(`/spaces/${slug}`, 'layout')
    refreshSite(slug)
  }
  revalidatePath('/spaces/directory')
  return ok({ slug: next })
}
