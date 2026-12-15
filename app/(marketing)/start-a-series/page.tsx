// /start-a-series (LIVE-3003): the Start a Series builder, the weekly twin of Post Your Event (owner 2026-12-02). A
// visitor types a weekly class or circle signed out and signs in at the end; a member posts it straight away. It is
// posted through createEvent as a weekly series on the person's Space when they run one, else as their own standalone
// series (LIVE-3949: no Space is ever made for it). ?done=1 is the landing after the hand-over (app/finish/[feature]) and
// opens on the series just posted. The body lives in components/frequency/site/pages/feature-builder.
import type { Metadata } from 'next'
import { JsonLd } from '@/components/json-ld'
import { StartASeriesPage } from '@/components/frequency/site/pages/feature-builder/start-a-series'
import { getMyProfileId } from '@/lib/auth'
import { newestPostedEventSlug } from '@/lib/feature-builder/posted-event'
import { listOwnedSpaces } from '@/lib/launch/spaces-io'
import { FREQUENCY_PAGE_SEO, frequencyPageJsonLd, frequencyPageMetadata } from '@/lib/seo/frequency-pages'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = frequencyPageMetadata(FREQUENCY_PAGE_SEO.startSeries)

export default async function StartASeriesRoute({ searchParams }: { searchParams: Promise<{ done?: string; e?: string }> }) {
  const params = await searchParams
  const profileId = await getMyProfileId()
  // ?done=1 opens on the series just posted (its first date), with or without a Space (LIVE-3949); the newest Space is
  // only the fallback when the series cannot be read back.
  const finished = profileId && params.done === '1' ? profileId : null
  const posted = finished ? await newestPostedEventSlug(finished) : null
  const newest = finished && !posted ? (await listOwnedSpaces(finished)).at(-1) : undefined
  const done = posted ? { liveHref: `/events/${posted}` } : newest ? { liveHref: `/spaces/${newest.slug}` } : null
  const error = params.e === 'save' || params.e === 'draft' ? params.e : null
  return (
    <>
      <JsonLd data={frequencyPageJsonLd(FREQUENCY_PAGE_SEO.startSeries)} />
      <StartASeriesPage signedIn={!!profileId} done={done} error={error} />
    </>
  )
}
