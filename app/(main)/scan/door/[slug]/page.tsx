// SCAN TICKETS AT THE DOOR (LIVE-4170). The host's camera for an event: point it at a guest's ticket QR
// and it checks them in (components/events/door-scanner.tsx, actions beside this file).
//
// Lives under /scan so it shares the scanner's camera=(self) Permissions-Policy (next.config.ts
// CAMERA_ROUTES); every other page refuses the camera. Same gate as its actions (doorAccess,
// lib/events/door-access.ts): the event's host, an accepted cohost, or Space staff who hold the Events
// feature. A Space editor flag alone does not open it. Anyone else gets a 404, so a private event's
// slug never leaks through this route.

import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getMyProfileId } from '@/lib/auth'
import { getEventCapabilities } from '@/lib/core/load-capabilities'
import { doorAccess } from '@/lib/events/door-access'
import { doorCounts, listDoorReviews } from '@/lib/events/ticket-pass-store'
import { signDoorShift } from '@/lib/events/door-shift'
import { FocusTemplate } from '@/components/templates'
import { ScreenLayer } from '@/components/scan/screen-layer'
import { DoorScanner } from '@/components/events/door-scanner'
import { DoorReviews } from '@/components/events/door-reviews'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Scan tickets',
  robots: { index: false, follow: false },
}

export default async function DoorScanPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ view?: string }>
}) {
  const [{ slug }, { view }] = await Promise.all([params, searchParams])
  const profileId = await getMyProfileId()
  if (!profileId) redirect(`/sign-in?next=${encodeURIComponent(`/scan/door/${slug}`)}`)

  const supabase = await createClient()
  const { data } = await supabase.from('events').select('id, title').eq('slug', slug).maybeSingle()
  const ev = data as { id: string; title: string } | null
  if (!ev) notFound()
  if (!(await doorAccess(ev.id, profileId))) notFound()
  // The Manage page (the guest list) has its own gate, which an accepted cohost does not pass. Their
  // way out of the scanner is the event page, never a link that answers not found.
  const guestList = (await getEventCapabilities(ev.id)).has('event.editSettings')
  const back = guestList
    ? { href: `/events/${encodeURIComponent(slug)}/manage?section=guests`, label: 'Guest list' }
    : { href: `/events/${encodeURIComponent(slug)}`, label: 'Event' }

  // Offline scans that could not admit anyone wait here for the person running the door.
  const reviews = await listDoorReviews(ev.id)
  if (view === 'review') {
    return (
      <FocusTemplate eyebrow="Scans to review" title={ev.title} back={{ href: `/scan/door/${encodeURIComponent(slug)}`, label: 'Scan tickets' }}>
        <DoorReviews eventId={ev.id} slug={slug} reviews={reviews} guestList={guestList} />
      </FocusTemplate>
    )
  }

  // The scanner itself is a full-screen camera layer above the page; the Focus shell is what is under
  // it (and what a reader with no camera script sees).
  return (
    <FocusTemplate eyebrow="Scan tickets" title={ev.title} back={back}>
      <ScreenLayer>
        <DoorScanner
          eventId={ev.id}
          slug={slug}
          title={ev.title}
          initialCounts={await doorCounts(ev.id)}
          shift={signDoorShift(ev.id, profileId)}
          reviewCount={reviews?.length ?? 0}
          guestList={guestList}
        />
      </ScreenLayer>
    </FocusTemplate>
  )
}
