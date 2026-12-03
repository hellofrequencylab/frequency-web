import type { Metadata } from 'next'
import { Suspense } from 'react'
import { notFound, redirect } from 'next/navigation'
import { CREATOR_CALL_BOOKING_SLUG, ROOT_SPACE_SLUG, rootBookingRedirect } from '@/lib/events/creator-call'
import { getMyProfileId } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { setActiveSpace } from '@/lib/spaces/active-space'
import { EntityCta } from '@/components/widgets/entity/entity-cta'
import { ProfileBodySkeleton } from '@/components/spaces/profile-body-skeleton'
import { spaceProfileMetadata } from '@/lib/spaces/profile-metadata'
import { madeWithUrl } from '@/lib/marketing/made-with'

// THE RESERVED ACTION PAGE. In the feature-block profile, content pages are operator-composed Puck
// docs, but the TRANSACTIONAL surface (booking slot picker / membership join / donate / enroll /
// tickets, branched by Space type) stays a real interactive widget, not a static block. It lives here,
// at the reserved `book` slug, and is the destination of the profile's single primary CTA (best-practice
// one-CTA). The identity Hero + nav chrome come from the (profile) layout; this renders the action body
// only. `EntityCta` reads the active Space and renders the right surface for the type.

// Its OWN canonical + title. Without this the tab inherits the Space ROOT's metadata and declares
// itself a duplicate of a page it is not (FINALIZE-PLAN §9.5).
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  return spaceProfileMetadata(slug, {
    segment: 'book',
    label: 'Book',
    describe: (brandName) => `Book a time, join, or buy tickets with ${brandName}.`,
  })
}

/** BOOK-013: `?service=<id>` is a shareable link to one service. Only a plain id-shaped value passes; the
 *  booking surface then ignores any id that is not one of the Space's active services. */
function serviceParam(raw: string | string[] | undefined): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw
  return value && /^[0-9a-zA-Z-]{1,64}$/.test(value) ? value : null
}

/** BOOK-022: `?at=<instant>` is a link to one open time (lib/messages/offer-times.ts writes them). Only a
 *  full UTC instant passes, and the picker preselects it only while it is still one of the open times. */
function startsAtParam(raw: string | string[] | undefined): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(value)) return null
  const at = new Date(value)
  return Number.isNaN(at.getTime()) ? null : at.toISOString()
}

export default async function SpaceActionPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { slug } = await params
  const query = await searchParams
  // LIVE-3015: the root Space is a blank platform row, never a booking page. Links sent before the walkthrough
  // moved (/spaces/frequency/book?service=...) land on the branded Frequency Space with their query intact.
  if (slug === ROOT_SPACE_SLUG) redirect(rootBookingRedirect(query, CREATOR_CALL_BOOKING_SLUG))
  const serviceId = serviceParam(query.service)
  const startsAt = startsAtParam(query.at)
  const viewerProfileId = await getMyProfileId()
  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) notFound()
  setActiveSpace(space)

  return (
    <>
      <Suspense fallback={<ProfileBodySkeleton />}>
        <EntityCta serviceId={serviceId} startsAt={startsAt} />
      </Suspense>
      {/* The quiet mark that lets a customer find Frequency (LIVE-804). */}
      <p className="mt-8 text-center text-2xs text-muted">
        <a href={madeWithUrl('booking-page')} className="hover:text-text hover:underline">
          Made with Frequency
        </a>
      </p>
    </>
  )
}
