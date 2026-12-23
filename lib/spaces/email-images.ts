'use server'

import { getMyProfileId } from '@/lib/auth'
import { getSpaceById } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { searchSpaceLibraryImages } from '@/lib/library/store'
import { uploadAuthorizedLoomImage } from '@/lib/loom/authorized-image-upload'

// The photo popup's reads and writes for a SPACE'S email editor (components/admin/email-studio/loom/
// email-image-source.tsx). Same gate as every other write in that editor (lib/spaces/email-drafts.ts):
// the caller must be able to edit THIS Space, checked fresh. Uploads land in the Space's own Loom, under
// its own storage budget, never in Frequency's library.

async function spaceEditor(spaceId: string): Promise<{ spaceId: string; profileId: string } | null> {
  if (typeof spaceId !== 'string' || !spaceId) return null
  const profileId = await getMyProfileId()
  if (!profileId) return null
  const space = await getSpaceById(spaceId)
  if (!space) return null
  const caps = await getSpaceCapabilities(space, profileId, { freshMembership: true })
  return caps.canEditProfile ? { spaceId: space.id, profileId } : null
}

/** The Space's own images plus the public library. An unauthorized caller gets []. */
export async function listSpaceEmailImages(
  spaceId: string,
  query?: string,
): Promise<{ id: string; title: string; url: string; alt: string | null }[]> {
  try {
    const who = await spaceEditor(spaceId)
    if (!who) return []
    return await searchSpaceLibraryImages(who.spaceId, typeof query === 'string' ? query : undefined)
  } catch {
    return []
  }
}

/** File one image into the Space's own Loom and return its address. */
export async function uploadSpaceEmailImage(
  spaceId: string,
  formData: FormData,
): Promise<{ url: string; id: string } | { error: string }> {
  try {
    const who = await spaceEditor(spaceId)
    if (!who) return { error: 'You do not have access to add images to this Space.' }
    return await uploadAuthorizedLoomImage(who.spaceId, who.profileId, formData)
  } catch {
    return { error: 'That upload did not go through. Try again.' }
  }
}
