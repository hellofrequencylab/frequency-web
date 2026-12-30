import 'server-only'

import { loadStoredProfile } from '@/lib/launch/personal-io'
import { personalSpotlightHref } from '@/lib/launch/personal'
import { listOwnedSpaces } from '@/lib/launch/spaces-io'
import { getPublishedSpotlight } from '@/lib/spotlight/data'
import { createClient } from '@/lib/supabase/server'
import { markFeatureDraftFinished, readOpenFeatureDraft } from './draft-io'
import { clearFeatureHold, readFeatureHold } from './hold'
import type { FeatureDraft } from './draft'
import type { PublishedFeature, Publisher } from './publication'

export async function publishedProfileLink(profileId: string, handle: string | null | undefined) {
  if (!handle) return null
  const page = await getPublishedSpotlight(handle).catch(() => null)
  return page?.profile.id === profileId ? personalSpotlightHref(page.profile.handle) : null
}

async function ownEmail() {
  const { data } = await (await createClient()).auth.getUser()
  return data.user?.email?.trim().toLowerCase() || null
}

async function resume(feature: PublishedFeature) {
  const hold = await readFeatureHold()
  if (hold?.feature === feature) return hold.draft
  const email = await ownEmail()
  return email ? readOpenFeatureDraft(email, feature) : null
}

export async function loadPublisher(profileId: string | null, feature: PublishedFeature, reviewing: boolean): Promise<Publisher | null> {
  if (!profileId) return null
  const [profile, owned, review] = await Promise.all([
    loadStoredProfile(profileId),
    feature === 'spotlight' ? [] : listOwnedSpaces(profileId),
    reviewing ? resume(feature) : null,
  ])
  if (!profile) return null
  return {
    profileId,
    name: profile.displayName || (profile.handle ? '@' + profile.handle : 'My personal profile'),
    handle: profile.handle,
    spaces: owned.map(({ id, name, slug }) => ({ id, name, slug })),
    review,
  }
}

// A different tab may have started another draft since this review opened.
export async function finishReview(feature: PublishedFeature, reviewed: FeatureDraft) {
  const match = (draft: FeatureDraft | null) => JSON.stringify(draft) === JSON.stringify(reviewed)
  const hold = await readFeatureHold()
  if (hold?.feature === feature && match(hold.draft)) await clearFeatureHold()
  const email = await ownEmail()
  if (email && match(await readOpenFeatureDraft(email, feature))) {
    await markFeatureDraftFinished(email, feature)
  }
}
