import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { createZoomMeeting, deleteZoomMeeting, updateZoomMeeting, type ZoomMeetingInput } from '@/lib/integrations/zoom/api'
import { markZoomBroken, zoomAccessTokenFor } from '@/lib/integrations/zoom/store'

// A MEETING PER BOOKING (BOOK-024). When a service is set to Zoom, each confirmed booking gets its own
// Zoom meeting on the host's connected account, and the join link is stored on the booking so the
// confirmation, the reminder and the calendar invite all carry it (booking-notify reads it first).
//
// WHOSE ACCOUNT. The host the booking was given to; else the service's hosts in the owner's order (a
// "together" booking); else the Space's owner. The first of those with a working Zoom connection makes
// the meeting. Nobody connected means no meeting, and the service's own link is used, as before.
//
// LIFECYCLE. A reschedule places a new booking linked by rescheduled_from: the old booking's meeting is
// MOVED to the new time (same link) when the same person hosts, else deleted and a new one made. A cancel
// deletes the meeting. Everything here is best-effort: a Zoom hiccup never blocks or undoes a booking.

type Admin = ReturnType<typeof createAdminClient>
type Loose = {
  select: (cols: string) => Loose
  eq: (col: string, val: unknown) => Loose
  not: (col: string, op: string, val: unknown) => Loose
  order: (col: string, opts: { ascending: boolean }) => Loose
  update: (value: Record<string, unknown>) => Loose
  maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error: unknown }>
  then: PromiseLike<{ data: Record<string, unknown>[] | null; error: unknown }>['then']
}
function from(admin: Admin, table: string): Loose {
  return (admin as unknown as { from: (t: string) => Loose }).from(table)
}

const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)

interface MeetingRow {
  id: string
  spaceId: string
  serviceTypeId: string | null
  hostProfileId: string | null
  startsAt: string
  endsAt: string
  status: string
  rescheduledFrom: string | null
  meetingId: string | null
  meetingHost: string | null
}

async function readMeetingRow(admin: Admin, bookingId: string): Promise<MeetingRow | null> {
  try {
    const { data, error } = await from(admin, 'space_bookings')
      .select('id, space_id, service_type_id, host_profile_id, starts_at, ends_at, status, rescheduled_from, meeting_id, meeting_host_profile_id')
      .eq('id', bookingId)
      .maybeSingle()
    if (error || !data) return null
    return {
      id: String(data.id),
      spaceId: String(data.space_id),
      serviceTypeId: str(data.service_type_id),
      hostProfileId: str(data.host_profile_id),
      startsAt: String(data.starts_at),
      endsAt: String(data.ends_at),
      status: String(data.status),
      rescheduledFrom: str(data.rescheduled_from),
      meetingId: str(data.meeting_id),
      meetingHost: str(data.meeting_host_profile_id),
    }
  } catch {
    return null
  }
}

/** The people whose Zoom may hold a booking's meeting, best first, without repeats. Pure. */
export function meetingHostCandidates(input: {
  bookingHost: string | null
  serviceHosts: readonly string[]
  spaceOwner: string | null
}): string[] {
  const out: string[] = []
  for (const id of [input.bookingHost, ...input.serviceHosts, input.spaceOwner]) {
    if (id && !out.includes(id)) out.push(id)
  }
  return out
}

/** A meeting's title: the service and the Space, never the booker's name or answers. Pure. */
export function meetingTopic(serviceName: string | null, spaceName: string | null): string {
  const service = serviceName?.trim() || 'Booking'
  const space = spaceName?.trim()
  return space && space !== service ? `${service}, ${space}` : service
}

async function clearMeeting(admin: Admin, bookingId: string): Promise<void> {
  try {
    await from(admin, 'space_bookings')
      .update({ meeting_provider: null, meeting_id: null, meeting_join_url: null, meeting_host_profile_id: null })
      .eq('id', bookingId)
  } catch {
    /* best-effort */
  }
}

async function deleteMeetingOf(admin: Admin, row: { id: string; meetingId: string | null; meetingHost: string | null }): Promise<void> {
  if (!row.meetingId) return
  if (row.meetingHost) {
    const token = await zoomAccessTokenFor(row.meetingHost)
    if (token) {
      const res = await deleteZoomMeeting(token, row.meetingId)
      if (!res.ok && res.error === 'auth') await markZoomBroken(row.meetingHost, 'Zoom stopped accepting this connection. Connect Zoom again.')
    }
  }
  await clearMeeting(admin, row.id)
}

/**
 * Make (or move) the Zoom meeting for a confirmed booking. Call before the confirmation goes out, so the
 * email and invite carry the link. Idempotent: a booking that already has a meeting is left alone.
 */
export async function ensureBookingMeeting(bookingId: string): Promise<void> {
  try {
    const admin = createAdminClient()
    const row = await readMeetingRow(admin, bookingId)
    if (!row || row.status !== 'confirmed' || row.meetingId) return
    const previous = row.rescheduledFrom ? await readMeetingRow(admin, row.rescheduledFrom) : null

    const { data: service } = row.serviceTypeId
      ? await from(admin, 'space_service_types').select('name, meeting_provider').eq('id', row.serviceTypeId).maybeSingle()
      : { data: null }
    if (service?.meeting_provider !== 'zoom') {
      // The service no longer makes meetings (or never did): a meeting carried from the old time goes.
      if (previous?.meetingId) await deleteMeetingOf(admin, previous)
      return
    }

    const [{ data: space }, hostRows] = await Promise.all([
      from(admin, 'spaces').select('name, brand_name, owner_profile_id, is_sandbox').eq('id', row.spaceId).maybeSingle(),
      from(admin, 'space_service_type_hosts')
        .select('profile_id')
        .eq('service_type_id', row.serviceTypeId)
        .order('sort_order', { ascending: true })
        .then((r) => r, () => ({ data: null, error: true })),
    ])
    // LIVE-3782: a practice sandbox never makes a real Zoom meeting.
    if (space?.is_sandbox === true) return
    const candidates = meetingHostCandidates({
      bookingHost: row.hostProfileId,
      serviceHosts: (hostRows.data ?? []).map((h) => str(h.profile_id)).filter((id): id is string => !!id),
      spaceOwner: str(space?.owner_profile_id),
    })
    const input: ZoomMeetingInput = {
      topic: meetingTopic(str(service?.name), str(space?.brand_name) ?? str(space?.name)),
      startsAt: row.startsAt,
      durationMinutes: Math.max(1, Math.round((Date.parse(row.endsAt) - Date.parse(row.startsAt)) / 60000)),
    }

    // A move: keep the same meeting (and link) when the same person still hosts.
    if (previous?.meetingId && previous.meetingHost && candidates[0] === previous.meetingHost) {
      const token = await zoomAccessTokenFor(previous.meetingHost)
      if (token) {
        const moved = await updateZoomMeeting(token, previous.meetingId, input)
        if (moved.ok) {
          const { data: link } = await from(admin, 'space_bookings').select('meeting_join_url').eq('id', previous.id).maybeSingle()
          const joinUrl = str(link?.meeting_join_url)
          if (joinUrl) {
            await clearMeeting(admin, previous.id)
            await from(admin, 'space_bookings')
              .update({ meeting_provider: 'zoom', meeting_id: previous.meetingId, meeting_join_url: joinUrl, meeting_host_profile_id: previous.meetingHost })
              .eq('id', row.id)
            return
          }
        }
      }
    }
    if (previous?.meetingId) await deleteMeetingOf(admin, previous)

    for (const hostId of candidates) {
      const token = await zoomAccessTokenFor(hostId)
      if (!token) continue
      const made = await createZoomMeeting(token, input)
      if (!made.ok) {
        if (made.error === 'auth') await markZoomBroken(hostId, 'Zoom stopped accepting this connection. Connect Zoom again.')
        continue
      }
      await from(admin, 'space_bookings')
        .update({ meeting_provider: 'zoom', meeting_id: made.meeting.id, meeting_join_url: made.meeting.joinUrl, meeting_host_profile_id: hostId })
        .eq('id', row.id)
      return
    }
  } catch (err) {
    console.error('[booking] zoom meeting not made; the service link stands in', err)
  }
}

/** Delete a cancelled booking's Zoom meeting. Best-effort, never throws. */
export async function releaseBookingMeeting(bookingId: string): Promise<void> {
  try {
    const admin = createAdminClient()
    const row = await readMeetingRow(admin, bookingId)
    if (row?.meetingId) await deleteMeetingOf(admin, row)
  } catch {
    /* best-effort */
  }
}

/** Delete the meetings of every booking an order held (a refunded or cancelled paid booking). */
export async function releaseOrderMeetings(orderId: string): Promise<void> {
  try {
    const admin = createAdminClient()
    const { data } = await from(admin, 'space_bookings').select('id').eq('order_id', orderId).not('meeting_id', 'is', null)
    for (const r of data ?? []) {
      const id = str(r.id)
      if (id) await releaseBookingMeeting(id)
    }
  } catch {
    /* best-effort */
  }
}
