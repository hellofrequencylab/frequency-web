// /post-your-event (LIVE-3003): the Post Your Event builder, the door first outreach to local hosts opens (owner
// 2026-12-02). A visitor types one event signed out and signs in at the end; a member posts it straight away. It is
// posted through createEvent on the person's Space, made quietly when they have none. ?done=1 is the landing after the
// hand-over (app/finish/[feature]) and opens the Space the event went on. The body lives in
// components/frequency/site/pages/feature-builder.
import type { Metadata } from 'next'
import { JsonLd } from '@/components/json-ld'
import { PostYourEventPage } from '@/components/frequency/site/pages/feature-builder/post-your-event'
import { getMyProfileId } from '@/lib/auth'
import { listOwnedSpaces } from '@/lib/launch/spaces-io'
import { FREQUENCY_PAGE_SEO, frequencyPageJsonLd, frequencyPageMetadata } from '@/lib/seo/frequency-pages'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = frequencyPageMetadata(FREQUENCY_PAGE_SEO.postEvent)

export default async function PostYourEventRoute({ searchParams }: { searchParams: Promise<{ done?: string; e?: string }> }) {
  const params = await searchParams
  const profileId = await getMyProfileId()
  // The event went on the owner's newest Space, so that is the page ?done=1 opens (its calendar lists the event).
  const newest = profileId && params.done === '1' ? (await listOwnedSpaces(profileId)).at(-1) : undefined
  const done = newest ? { liveHref: `/spaces/${newest.slug}` } : null
  const error = params.e === 'save' || params.e === 'draft' ? params.e : null
  return (
    <>
      <JsonLd data={frequencyPageJsonLd(FREQUENCY_PAGE_SEO.postEvent)} />
      <PostYourEventPage signedIn={!!profileId} done={done} error={error} />
    </>
  )
}
