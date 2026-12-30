// After sign-in, review the publishing identity before creating public content.
import { PublicationReview } from '@/components/frequency/site/pages/feature-builder/publication-context'
import { loadPublisher } from '@/lib/feature-builder/publication-io'
import type { Metadata } from 'next'
import { JsonLd } from '@/components/json-ld'
import { PostYourEventPage } from '@/components/frequency/site/pages/feature-builder/post-your-event'
import { getMyProfileId } from '@/lib/auth'
import { readOpenFeatureDraft } from '@/lib/feature-builder/draft-io'
import { newestPostedEventSlug } from '@/lib/feature-builder/posted-event'
import { createClient } from '@/lib/supabase/server'
import { FREQUENCY_PAGE_SEO, frequencyPageJsonLd, frequencyPageMetadata } from '@/lib/seo/frequency-pages'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = frequencyPageMetadata(FREQUENCY_PAGE_SEO.postEvent)

export default async function PostYourEventRoute({ searchParams }: { searchParams: Promise<{ review?: string; posted?: string; done?: string; e?: string; resume?: string }> }) {
  const params = await searchParams
  const profileId = await getMyProfileId()
  const publisher = await loadPublisher(profileId, 'event', params.review === '1')
  // Older sign-in links may still return here. Only show a receipt for a confirmed public post.
  const finished = profileId && params.done === '1' ? { profileId, slug: params.posted, series: false } : null
  const post = finished ? await newestPostedEventSlug(finished) : null
  const posted = post?.slug
  const newest = publisher?.spaces.find(space => space.id === post?.spaceId)
  const done = newest ? { liveHref: posted ? `/events/${posted}` : `/spaces/${newest.slug}` } : posted ? { liveHref: `/events/${posted}` } : null
  const error = params.e === 'save' || params.e === 'draft' ? params.e : null
  // ?resume=1: a reminder link for a draft saved part way (app/finish/[feature]) opens the builder with what they typed,
  // read for the signed-in session's own address only.
  const seed = profileId && params.resume === '1' ? (await resumeDraft()) ?? undefined : undefined
  return (
    <PublicationReview value={publisher}>
      <JsonLd data={frequencyPageJsonLd(FREQUENCY_PAGE_SEO.postEvent)} />
      <PostYourEventPage signedIn={!!profileId} done={done} error={error} seed={seed} />
    </PublicationReview>
  )
}

async function resumeDraft() {
  try {
    const { data } = await (await createClient()).auth.getUser()
    const email = data.user?.email?.trim().toLowerCase()
    return email ? await readOpenFeatureDraft(email, 'event', { partial: true }) : null
  } catch {
    return null
  }
}
