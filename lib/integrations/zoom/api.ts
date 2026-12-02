// ZOOM MEETINGS API (BOOK-024). The four calls bookings need, on the connected host's own account:
// who am I, make a meeting, move it, delete it. Every call is bounded (8s), never follows a redirect, and
// answers a small result instead of throwing. `request` is injectable so the shapes are unit-tested.

const API = 'https://api.zoom.us/v2'

/** 'auth' means the token was refused (connect again); 'gone' means the meeting no longer exists. */
export type ZoomCallError = 'auth' | 'gone' | 'failed'

export interface ZoomMeeting {
  id: string
  joinUrl: string
}

export interface ZoomMeetingInput {
  topic: string
  startsAt: string
  durationMinutes: number
  agenda?: string | null
}

async function call(
  accessToken: string,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body: unknown,
  request: typeof fetch,
): Promise<{ ok: true; data: unknown } | { ok: false; error: ZoomCallError }> {
  try {
    const response = await request(`${API}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: 'application/json',
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(8000),
      redirect: 'error',
      cache: 'no-store',
    })
    if (response.status === 401) return { ok: false, error: 'auth' }
    if (response.status === 404) return { ok: false, error: 'gone' }
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined)
      return { ok: false, error: 'failed' }
    }
    if (response.status === 204) return { ok: true, data: null }
    return { ok: true, data: await response.json().catch(() => null) }
  } catch {
    return { ok: false, error: 'failed' }
  }
}

/** A Zoom join link we are willing to send to a booker: https on a zoom.us host. Pure. */
export function cleanZoomJoinUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 1000) return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:') return null
    if (url.hostname !== 'zoom.us' && !url.hostname.endsWith('.zoom.us')) return null
    return url.href
  } catch {
    return null
  }
}

/** Zoom's meeting id as a digit string, or null. Pure. */
export function cleanZoomMeetingId(value: unknown): string | null {
  const id = typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : value
  return typeof id === 'string' && /^[0-9]{6,20}$/.test(id) ? id : null
}

/** The body Zoom wants for a scheduled meeting at an absolute instant. Pure. The host's own Zoom
 *  defaults (waiting room, passcode) apply; we only set what the booking decides. */
export function zoomMeetingBody(input: ZoomMeetingInput): Record<string, unknown> {
  const start = new Date(input.startsAt)
  return {
    topic: input.topic.trim().slice(0, 200) || 'Booking',
    type: 2,
    start_time: start.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    timezone: 'UTC',
    duration: Math.max(1, Math.min(1440, Math.round(input.durationMinutes))),
    ...(input.agenda?.trim() ? { agenda: input.agenda.trim().slice(0, 2000) } : {}),
  }
}

export async function zoomWhoAmI(
  accessToken: string,
  request: typeof fetch = fetch,
): Promise<{ id: string; email: string | null } | null> {
  const res = await call(accessToken, 'GET', '/users/me', undefined, request)
  if (!res.ok || !res.data || typeof res.data !== 'object') return null
  const d = res.data as Record<string, unknown>
  if (typeof d.id !== 'string' || !d.id) return null
  return { id: d.id.slice(0, 200), email: typeof d.email === 'string' ? d.email.slice(0, 320) : null }
}

export async function createZoomMeeting(
  accessToken: string,
  input: ZoomMeetingInput,
  request: typeof fetch = fetch,
): Promise<{ ok: true; meeting: ZoomMeeting } | { ok: false; error: ZoomCallError }> {
  const res = await call(accessToken, 'POST', '/users/me/meetings', zoomMeetingBody(input), request)
  if (!res.ok) return res
  const d = (res.data ?? {}) as Record<string, unknown>
  const id = cleanZoomMeetingId(d.id)
  const joinUrl = cleanZoomJoinUrl(d.join_url)
  return id && joinUrl ? { ok: true, meeting: { id, joinUrl } } : { ok: false, error: 'failed' }
}

export async function updateZoomMeeting(
  accessToken: string,
  meetingId: string,
  input: ZoomMeetingInput,
  request: typeof fetch = fetch,
): Promise<{ ok: true } | { ok: false; error: ZoomCallError }> {
  if (!cleanZoomMeetingId(meetingId)) return { ok: false, error: 'gone' }
  const res = await call(accessToken, 'PATCH', `/meetings/${meetingId}`, zoomMeetingBody(input), request)
  return res.ok ? { ok: true } : res
}

/** Delete a meeting. A meeting that is already gone counts as deleted. */
export async function deleteZoomMeeting(
  accessToken: string,
  meetingId: string,
  request: typeof fetch = fetch,
): Promise<{ ok: true } | { ok: false; error: ZoomCallError }> {
  if (!cleanZoomMeetingId(meetingId)) return { ok: true }
  const res = await call(accessToken, 'DELETE', `/meetings/${meetingId}?schedule_for_reminder=false`, undefined, request)
  if (res.ok || res.error === 'gone') return { ok: true }
  return res
}
