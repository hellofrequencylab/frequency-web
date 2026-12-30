// After sign-in, review the publishing identity before creating public content.
import { PublicationReview } from '@/components/frequency/site/pages/feature-builder/publication-context'
import { loadPublisher, publishedProfileLink } from '@/lib/feature-builder/publication-io'
import type { Metadata } from 'next'
import { JsonLd } from '@/components/json-ld'
import { FreeSpotlightPage } from '@/components/frequency/site/pages/feature-builder/free-spotlight'
import { getMyProfileId } from '@/lib/auth'
import { loadKnownFacts } from '@/lib/feature-builder/known-io'
import { seedFor } from '@/lib/feature-builder/carry'
import { FREQUENCY_PAGE_SEO, frequencyPageJsonLd, frequencyPageMetadata } from '@/lib/seo/frequency-pages'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = frequencyPageMetadata(FREQUENCY_PAGE_SEO.freeSpotlight)

export default async function FreeSpotlightRoute({ searchParams }: { searchParams: Promise<{ review?: string; done?: string; e?: string }> }) {
  const params = await searchParams
  const profileId = await getMyProfileId()
  const publisher = await loadPublisher(profileId, 'spotlight', params.review === '1')
  const liveHref = profileId && params.done === '1' ? await publishedProfileLink(profileId, publisher?.handle) : null
  const done = liveHref ? { liveHref } : null
  const seed = profileId && !done && !publisher?.review ? seedFor('spotlight', await loadKnownFacts(profileId)) : undefined
  const error = params.e === 'save' || params.e === 'draft' ? params.e : null
  return (
    <PublicationReview value={publisher}>
      <JsonLd data={frequencyPageJsonLd(FREQUENCY_PAGE_SEO.freeSpotlight)} />
      <FreeSpotlightPage signedIn={!!profileId} done={done} error={error} seedName={publisher?.name} seed={seed} />
    </PublicationReview>
  )
}
