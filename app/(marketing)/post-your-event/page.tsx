// /post-your-event (LIVE-3003): the Post Your Event builder, the door first outreach to local hosts opens (owner
// 2026-12-02). A visitor types one event signed out and signs in at the end; a member posts it straight away. It is
// posted through createEvent on the person's Space, made quietly when they have none. ?done=1 is the landing after the
// hand-over (app/finish/[feature]) and opens the Space the event went on; ?resume=1 refills a draft saved part way. The body lives in
// components/frequency/site/pages/feature-builder.
import type { Metadata } from 'next'
import { JsonLd } from '@/components/json-ld'
import { PostYourEventPage } from '@/components/frequency/site/pages/feature-builder/post-your-event'
import { getMyProfileId } from '@/lib/auth'
import { listOwnedSpaces } from '@/lib/launch/spaces-io'
import { readOpenFeatureDraft } from '@/lib/feature-builder/draft-io'
import { createClient } from '@/lib/supabase/server'
import { FREQUENCY_PAGE_SEO, frequencyPageJsonLd, frequencyPageMetadata } from '@/lib/seo/frequency-pages'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = frequencyPageMetadata(FREQUENCY_PAGE_SEO.postEvent)

export default async function PostYourEventRoute({ searchParams }: { searchParams: Promise<{ done?: string; e?: string; resume?: string }> }) {
  const params = await searchParams
  const profileId = await getMyProfileId()
  // The event went on the owner's newest Space, so that is the page ?done=1 opens (its calendar lists the event).
  const newest = profileId && params.done === '1' ? (await listOwnedSpaces(profileId)).at(-1) : undefined
  const done = newest ? { liveHref: `/spaces/${newest.slug}` } : null
  const error = params.e === 'save' || params.e === 'draft' ? params.e : null
  // ?resume=1: a reminder link for a draft saved part way (app/finish/[feature]) opens the builder with what they typed,
  // read for the signed-in session's own address only.
  const seed = profileId && params.resume === '1' ? (await resumeDraft()) ?? undefined : undefined
  return (
    <>
      <JsonLd data={frequencyPageJsonLd(FREQUENCY_PAGE_SEO.postEvent)} />
      <PostYourEventPage signedIn={!!profileId} done={done} error={error} seed={seed} />
    </>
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
