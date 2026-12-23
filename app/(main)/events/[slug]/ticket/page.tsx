import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getMyProfileId } from '@/lib/auth'
import { ticketPassPath } from '@/lib/events/ticket-pass'
import { myTicketPassToken } from '@/lib/events/ticket-pass-store'

export const metadata = { title: 'Your ticket' }

// "SHOW MY TICKET" (LIVE-4170). The signed-in member's way to their own pass for an event: find the
// seat they hold (a live ticket first, else their RSVP) and go to its ticket page. A guest's way in is
// the "Show my ticket" button on their spot page, which already holds the seat.

export const dynamic = 'force-dynamic'

export default async function MyTicketPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const eventHref = `/events/${encodeURIComponent(slug)}`
  const profileId = await getMyProfileId()
  if (!profileId) redirect(`/sign-in?next=${encodeURIComponent(`${eventHref}/ticket`)}`)

  const supabase = await createClient()
  const { data } = await supabase.from('events').select('id').eq('slug', slug).maybeSingle()
  const ev = data as { id: string } | null
  if (!ev) notFound()

  const token = await myTicketPassToken(ev.id, profileId)
  redirect(token ? ticketPassPath(slug, token) : eventHref)
}
