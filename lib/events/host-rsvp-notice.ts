import 'server-only'
import { after } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { notifyEventPeople } from '@/lib/notifications/event-notice'
import { resolveHostingSpaceIdFromRow } from './host-space'
import { hostRsvpLine, type HostRsvpNotice } from './rsvp-gate'

type Db = ReturnType<typeof createAdminClient>
type HostEvent = { host_id: string | null; host_space_id: string | null; space_id: string | null }

// An unclaimed listing's venue and the inherited root are never the host.
export async function rsvpRecipient(db: Db, event: HostEvent): Promise<string | null> {
  if (event.host_id) return event.host_id
  if (!event.host_space_id) return null
  const id = await resolveHostingSpaceIdFromRow(event)
  if (!id) return null
  const { data, error } = await db.from('spaces').select('owner_profile_id, type, status').eq('id', id).maybeSingle()
  if (error) throw error
  return data?.status === 'active' && data.type !== 'root' ? data.owner_profile_id : null
}

// The guest RPC deliberately returns the same receipt for a seat and a refusal.
// Only a recent, persisted guest seat for this exact pair can cause a bell.
// The five-minute limit excludes resubmissions of historical seats.
export async function guestHostNotice(eventId: string, email: string): Promise<void> {
  try {
    const db = createAdminClient()
    const { data: seat, error } = await db.from('event_rsvps')
      .select('id, status, approval_status')
      .eq('event_id', eventId).eq('guest_email', email)
      .gte('created_at', new Date(Date.now() - 5 * 60_000).toISOString())
      .is('profile_id', null).is('guest_claimed_by', null).is('from_ticket_id', null)
      .maybeSingle()
    if (error) throw error
    if (seat?.status !== 'going') return
    const kind: HostRsvpNotice | null = seat.approval_status === 'pending' ? 'rsvp_request'
      : seat.approval_status === 'none' || seat.approval_status === 'approved' ? 'rsvp_going' : null
    if (!kind) return
    const { data: event, error: eventError } = await db.from('events')
      .select('title, host_id, host_space_id, space_id, is_cancelled, starts_at')
      .eq('id', eventId).eq('visibility', 'public').eq('status', 'published').is('removed_at', null).maybeSingle()
    if (eventError) throw eventError
    if (!event || event.is_cancelled || !(Date.parse(event.starts_at ?? '') > Date.now())) return
    const recipient = await rsvpRecipient(db, event)
    if (!recipient) return
    await notifyEventPeople([recipient], null, kind, eventId, `A guest ${hostRsvpLine(kind, event.title)}`, `guest-rsvp:${seat.id}`)
  } catch {
    console.warn('[events] guest host notice failed', { eventId })
  }
}

// Keep the existence of the seat out of the public response and its duration.
export function scheduleGuestHostNotice(eventId: string, email: string): void {
  try {
    after(() => guestHostNotice(eventId, email))
  } catch {
    console.warn('[events] guest host notice has no request scope', { eventId })
  }
}
