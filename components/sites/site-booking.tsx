'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { CalendarDays, Loader2 } from 'lucide-react'
import { listGuestOpenSlotsAction } from '@/lib/spaces/booking-actions'
import type { OpenSlot, ServiceType } from '@/lib/spaces/booking'
import { BookingPicker } from '@/modules/booking/client'
import { BookingServiceMember } from '@/modules/booking/client'
import { EmptyState } from '@/components/ui/empty-state'

// THE WEBSITE'S BOOK PAGE BODY (LIVE-835, client). The same service-first picker a member uses on the Space
// page, in guest mode: a visitor books with a name and an email and never leaves the website. The page is
// cached, so the services come from the render and the open times load live, here, through the anonymous
// guest door (the server re-checks the slot on every booking anyway). With no services it is the flat time
// picker over the Space's windows.
//
// SERVICE LINK (BOOK-013): `?service=<id>` preselects that service, as on the Space's own Book page. The page
// is cached, so the id is read in the browser after hydration, never on the server; an id that is not an
// active service is ignored by BookingServiceMember.
//
// COPY: plain camp-counselor voice, no em/en dashes, and no word about Frequency: the website is the owner's.

const NO_OP_SUBSCRIBE = () => () => {}

/** The `?service=` id from the address bar; null on the server and the first client render. */
function useServiceParam(): string | null {
  return useSyncExternalStore(
    NO_OP_SUBSCRIBE,
    () => new URLSearchParams(window.location.search).get('service'),
    () => null,
  )
}

export function SiteBooking({
  spaceId,
  slug,
  services,
  timezone,
  origin = null,
  depositsLive = false,
  policy = null,
}: {
  /** LIVE-3887: the Space's booking policy, shown before the visitor confirms. */
  policy?: string | null
  spaceId: string
  slug: string
  services: ServiceType[]
  timezone: string
  /** LIVE-2594: the app origin, so a paid service sends the visitor to sign in and pay on the Space's Book page. */
  origin?: string | null
  /** LIVE-2594: whether this Space's bookings take payment (bookingDepositsLive), read on the server. */
  depositsLive?: boolean
}) {
  const serviceId = useServiceParam()
  if (services.length > 0) {
    return (
      <BookingServiceMember
        spaceId={spaceId}
        services={services}
        timezone={timezone}
        guest={{ slug }}
        initialServiceId={serviceId}
        depositsLive={depositsLive}
        policy={policy}
        payOnFrequency={origin ? { origin, slug } : null}
      />
    )
  }
  return <SiteFlatBooking spaceId={spaceId} slug={slug} timezone={timezone} policy={policy} />
}

/** No services: load the Space's open times on mount and hand them to the guest picker. */
function SiteFlatBooking({ spaceId, slug, timezone, policy }: { spaceId: string; slug: string; timezone: string; policy: string | null }) {
  const [slots, setSlots] = useState<OpenSlot[] | null>(null)

  useEffect(() => {
    let live = true
    listGuestOpenSlotsAction(slug, null)
      .then((open) => {
        if (live) setSlots(open)
      })
      .catch(() => {
        if (live) setSlots([])
      })
    return () => {
      live = false
    }
  }, [slug])

  if (slots === null) {
    return (
      <div className="flex items-center gap-2 px-1 text-body-sm text-muted">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading times
      </div>
    )
  }
  if (slots.length === 0) {
    return (
      <EmptyState
        icon={CalendarDays}
        title="No open times right now."
        description="Check back soon for new times, or send a message to find one that works."
      />
    )
  }
  return <BookingPicker spaceId={spaceId} slots={slots} spaceTimezone={timezone} guest={{ slug }} policy={policy} />
}
