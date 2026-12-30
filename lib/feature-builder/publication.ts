import type { FeatureId } from './catalog'
import type { FeatureDraft } from './draft'

export type PublishedFeature = 'spotlight' | 'event' | 'series'

export function needsPublicationReview(feature: FeatureId): feature is PublishedFeature {
  return feature === 'spotlight' || feature === 'event' || feature === 'series'
}

export type Publisher = {
  profileId: string
  name: string
  handle: string | null
  spaces: { id: string; name: string; slug: string }[]
  review: FeatureDraft | null
}

export function reviewedAccount(profileId: string, form: FormData) {
  return form.get('reviewedAccount') === profileId
}

export function selectEventHost<T extends { id: string }>(owned: T[], choice?: string) {
  if (choice === 'personal') return { ok: true as const, space: null }
  const space = owned.find(item => item.id === choice)
  return space ? { ok: true as const, space } : { ok: false as const, error: 'Choose an active Space you own or post under your own name.' }
}
