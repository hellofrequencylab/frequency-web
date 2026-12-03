// /start-a-series (LIVE-3003): the Start a Series builder, the weekly twin of Post Your Event (owner 2026-12-02). A
// visitor types a weekly class or circle signed out and signs in at the end; a member posts it straight away. It is
// posted through createEvent as a weekly series on the person's Space, made quietly when they have none. ?done=1 is the
// landing after the hand-over (app/finish/[feature]) and opens the Space the series went on. The body lives in
// components/frequency/site/pages/feature-builder.
import type { Metadata } from 'next'
import { JsonLd } from '@/components/json-ld'
import { StartASeriesPage } from '@/components/frequency/site/pages/feature-builder/start-a-series'
import { getMyProfileId } from '@/lib/auth'
import { listOwnedSpaces } from '@/lib/launch/spaces-io'
import { FREQUENCY_PAGE_SEO, frequencyPageJsonLd, frequencyPageMetadata } from '@/lib/seo/frequency-pages'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = frequencyPageMetadata(FREQUENCY_PAGE_SEO.startSeries)

export default async function StartASeriesRoute({ searchParams }: { searchParams: Promise<{ done?: string; e?: string }> }) {
  const params = await searchParams
  const profileId = await getMyProfileId()
  // The series went on the owner's newest Space, so that is the page ?done=1 opens (its calendar lists every week).
  const newest = profileId && params.done === '1' ? (await listOwnedSpaces(profileId)).at(-1) : undefined
  const done = newest ? { liveHref: `/spaces/${newest.slug}` } : null
  const error = params.e === 'save' || params.e === 'draft' ? params.e : null
  return (
    <>
      <JsonLd data={frequencyPageJsonLd(FREQUENCY_PAGE_SEO.startSeries)} />
      <StartASeriesPage signedIn={!!profileId} done={done} error={error} />
    </>
  )
}
