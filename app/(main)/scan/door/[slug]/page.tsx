// SCAN TICKETS AT THE DOOR (LIVE-4170). The host's camera for an event: point it at a guest's ticket QR
// and it checks them in (components/events/door-scanner.tsx, actions beside this file).
//
// Lives under /scan so it shares the scanner's camera=(self) Permissions-Policy (next.config.ts
// CAMERA_ROUTES); every other page refuses the camera. Same gate as the Manage page: the host, a
// cohost, or someone who runs the event's Circle (event.editSettings). Anyone else gets a 404, so a
// private event's slug never leaks through this route.

import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getMyProfileId } from '@/lib/auth'
import { getEventCapabilities } from '@/lib/core/load-capabilities'
import { doorCounts } from '@/lib/events/ticket-pass-store'
import { FocusTemplate } from '@/components/templates'
import { DoorScanner } from '@/components/events/door-scanner'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Scan tickets',
  robots: { index: false, follow: false },
}

export default async function DoorScanPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const profileId = await getMyProfileId()
  if (!profileId) redirect(`/sign-in?next=${encodeURIComponent(`/scan/door/${slug}`)}`)

  const supabase = await createClient()
  const { data } = await supabase.from('events').select('id, title').eq('slug', slug).maybeSingle()
  const ev = data as { id: string; title: string } | null
  if (!ev) notFound()
  const caps = await getEventCapabilities(ev.id)
  if (!caps.has('event.editSettings')) notFound()

  // The scanner itself is a full-screen camera layer above the page; the Focus shell is what is under
  // it (and what a reader with no camera script sees).
  return (
    <FocusTemplate eyebrow="Scan tickets" title={ev.title}>
      <DoorScanner eventId={ev.id} slug={slug} title={ev.title} initialCounts={await doorCounts(ev.id)} />
    </FocusTemplate>
  )
}
