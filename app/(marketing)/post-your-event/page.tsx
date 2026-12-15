// /post-your-event (LIVE-3003): the Post Your Event builder, the door first outreach to local hosts opens (owner
// 2026-12-02). A visitor types one event signed out and signs in at the end; a member posts it straight away. It is
// posted through createEvent on the person's Space when they run one, else as their own standalone event (LIVE-3949: no
// Space is ever made for it). ?done=1 is the landing after the hand-over (app/finish/[feature]) and opens on the event
// just posted; ?resume=1 refills a draft saved part way. The body lives in components/frequency/site/pages/feature-builder.
import type { Metadata } from 'next'
import { JsonLd } from '@/components/json-ld'
import { PostYourEventPage } from '@/components/frequency/site/pages/feature-builder/post-your-event'
import { getMyProfileId } from '@/lib/auth'
import { listOwnedSpaces } from '@/lib/launch/spaces-io'
import { readOpenFeatureDraft } from '@/lib/feature-builder/draft-io'
import { newestPostedEventSlug } from '@/lib/feature-builder/posted-event'
import { createClient } from '@/lib/supabase/server'
import { FREQUENCY_PAGE_SEO, frequencyPageJsonLd, frequencyPageMetadata } from '@/lib/seo/frequency-pages'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = frequencyPageMetadata(FREQUENCY_PAGE_SEO.postEvent)

export default async function PostYourEventRoute({ searchParams }: { searchParams: Promise<{ done?: string; e?: string; resume?: string }> }) {
  const params = await searchParams
  const profileId = await getMyProfileId()
  // LIVE-3532: open on the event they just posted, so the done card can ask them to send it. LIVE-3949: that holds with
  // no Space too (the event is their own); the newest Space is only the fallback when the event cannot be read back.
  const finished = profileId && params.done === '1' ? profileId : null
  const posted = finished ? await newestPostedEventSlug(finished) : null
  const newest = finished && !posted ? (await listOwnedSpaces(finished)).at(-1) : undefined
  const done = newest ? { liveHref: posted ? `/events/${posted}` : `/spaces/${newest.slug}` } : posted ? { liveHref: `/events/${posted}` } : null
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
