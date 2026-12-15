import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { createZoomMeeting } from '@/lib/integrations/zoom/api'
import { markZoomBroken, zoomAccessTokenFor } from '@/lib/integrations/zoom/store'
import { eventZoomInput } from './event-zoom-input'

// A ZOOM MEETING FOR AN EVENT (LIVE-3926). A host with a connected Zoom (BOOK-024) presses one button
// and the event gets its own meeting on THEIR account; the join link lands in events.online_url, which
// the event page already shows only to people who are in (canAccessEventOnlineLink). It never replaces
// a link the host already set: the write is conditioned on online_url still being empty.

type MakeResult =
  | { ok: true; joinUrl: string }
  | { ok: false; reason: 'missing' | 'has_link' | 'not_connected' | 'failed' }

export async function makeEventZoomMeeting(eventId: string, profileId: string): Promise<MakeResult> {
  const admin = createAdminClient()
  const { data: row } = await admin
    .from('events')
    .select('id, title, starts_at, ends_at, time_zone, online_url, removed_at')
    .eq('id', eventId)
    .maybeSingle()
  if (!row || row.removed_at) return { ok: false, reason: 'missing' }
  if (row.online_url) return { ok: false, reason: 'has_link' }
  const input = eventZoomInput(row)
  if (!input) return { ok: false, reason: 'failed' }

  const token = await zoomAccessTokenFor(profileId)
  if (!token) return { ok: false, reason: 'not_connected' }
  const made = await createZoomMeeting(token, input)
  if (!made.ok) {
    if (made.error === 'auth') await markZoomBroken(profileId, 'Zoom stopped accepting this connection. Connect Zoom again.')
    return { ok: false, reason: made.error === 'auth' ? 'not_connected' : 'failed' }
  }

  const { data: saved } = await admin
    .from('events')
    .update({ online_url: made.meeting.joinUrl })
    .eq('id', eventId)
    .is('online_url', null)
    .select('id')
  if (!saved?.length) return { ok: false, reason: 'has_link' }
  return { ok: true, joinUrl: made.meeting.joinUrl }
}
