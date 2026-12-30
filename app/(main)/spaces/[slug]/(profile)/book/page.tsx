import { fundRequested } from '@/lib/spaces/give-intent'
import { collectiveSpaceLink } from '@/lib/sites/shear-collective'
import { publishedWebsiteSnapshot } from '@/lib/sites/editor/state'
import { readWebsitePublished } from '@/lib/spaces/website'
import type { Metadata } from 'next'
import { Suspense } from 'react'
import { notFound, redirect } from 'next/navigation'
import { CREATOR_CALL_BOOKING_SLUG, CREATOR_CALL_PATH, CREATOR_CALL_SERVICE_ID, ROOT_SPACE_SLUG, rootBookingRedirect, walkthroughOptionForService } from '@/lib/events/creator-call'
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

/** /walkthrough with the query a walkthrough Book link carried, minus `service` (the page books that one only). */
function walkthroughRedirect(query: Record<string, string | string[] | undefined>, length: number = 15): string {
  const out = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (key === 'service' || key === 'length' || value === undefined) continue
    for (const v of Array.isArray(value) ? value : [value]) out.append(key, v)
  }
  if (length !== 15) out.set('length', String(length))
  const qs = out.toString()
  return qs ? `${CREATOR_CALL_PATH}?${qs}` : CREATOR_CALL_PATH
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
  const serviceId = serviceParam(query.service)
  const startsAt = startsAtParam(query.at)
  const give = fundRequested(query.give, serviceId)
  // THE WALKTHROUGH PAGE (LIVE-3027, owner 2026-12-02): every Book link to the walkthrough service, on the root
  // Space (the first founder links) or on hq, opens Daniel's /walkthrough page, with ?at and utm_* carried over.
  if (serviceId === CREATOR_CALL_SERVICE_ID) redirect(walkthroughRedirect(query))
  // BOOK-033: the 30 and 90 minute walkthroughs open the same page on their length.
  const longer = walkthroughOptionForService(serviceId)
  if (longer) redirect(walkthroughRedirect(query, longer.minutes))
  // LIVE-3015: the root Space is a blank platform row, never a booking page. Anything else sent to its Book tab
  // lands on the branded Frequency Space with its query intact.
  if (slug === ROOT_SPACE_SLUG) redirect(rootBookingRedirect(query, CREATOR_CALL_BOOKING_SLUG))
  const viewerProfileId = await getMyProfileId()
  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) notFound()
  // BOOK-036: only the plain Book door moves to the Collective calendar. A link that names one service
  // (`?service=<id>`, BOOK-013) still opens that service here, with any `?at` time it carried.
  if (!give && !serviceId && space.slug === 'shearkarma' && readWebsitePublished(space.preferences)) {
    const href = collectiveSpaceLink(space.slug, publishedWebsiteSnapshot(space.preferences), 'practitioners')
    if (href) redirect(href)
  }
  setActiveSpace(space)

  return (
    <>
      <Suspense fallback={<ProfileBodySkeleton />}>
        {give ? <EntityCta give /> : <EntityCta serviceId={serviceId} startsAt={startsAt} />}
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
