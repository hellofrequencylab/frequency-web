// After sign-in, review the publishing identity before creating public content.
import { PublicationReview } from '@/components/frequency/site/pages/feature-builder/publication-context'
import { loadPublisher } from '@/lib/feature-builder/publication-io'
import type { Metadata } from 'next'
import { JsonLd } from '@/components/json-ld'
import { StartASeriesPage } from '@/components/frequency/site/pages/feature-builder/start-a-series'
import { getMyProfileId } from '@/lib/auth'
import { newestPostedEventSlug } from '@/lib/feature-builder/posted-event'
import { FREQUENCY_PAGE_SEO, frequencyPageJsonLd, frequencyPageMetadata } from '@/lib/seo/frequency-pages'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = frequencyPageMetadata(FREQUENCY_PAGE_SEO.startSeries)

export default async function StartASeriesRoute({ searchParams }: { searchParams: Promise<{ review?: string; posted?: string; done?: string; e?: string }> }) {
  const params = await searchParams
  const profileId = await getMyProfileId()
  const publisher = await loadPublisher(profileId, 'series', params.review === '1')
  // Older sign-in links may still return here. Only show a receipt for a confirmed public post.
  const finished = profileId && params.done === '1' ? { profileId, slug: params.posted, series: true } : null
  const post = finished ? await newestPostedEventSlug(finished) : null
  const posted = post?.slug
  const newest = publisher?.spaces.find(space => space.id === post?.spaceId)
  const done = newest ? { liveHref: posted ? `/events/${posted}` : `/spaces/${newest.slug}` } : posted ? { liveHref: `/events/${posted}` } : null
  const error = params.e === 'save' || params.e === 'draft' ? params.e : null
  return (
    <PublicationReview value={publisher}>
      <JsonLd data={frequencyPageJsonLd(FREQUENCY_PAGE_SEO.startSeries)} />
      <StartASeriesPage signedIn={!!profileId} done={done} error={error} />
    </PublicationReview>
  )
}
