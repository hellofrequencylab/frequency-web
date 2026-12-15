import type { ZoomMeetingInput } from '@/lib/integrations/zoom/api'
import { eventInstant } from '@/lib/time/zone'

// AN EVENT'S ZOOM MEETING, THE PURE HALF (LIVE-3926). Event times are stored as wall-clock UTC parts
// (lib/events/datetime.ts), so 10:00Z on a Pacific event means 10 AM Pacific. Zoom wants the true
// instant, so the start goes through eventInstant with the event's own zone. The length is the stored
// end minus the stored start (both wall-clock, so the difference is real), else one hour.

interface EventZoomRow {
  title: string | null
  starts_at: string | null
  ends_at: string | null
  time_zone: string | null
}

const DEFAULT_MINUTES = 60

export function eventZoomInput(row: EventZoomRow): ZoomMeetingInput | null {
  const start = eventInstant(row.starts_at, row.time_zone)
  if (!start) return null
  const startMs = row.starts_at ? new Date(withZ(row.starts_at)).getTime() : NaN
  const endMs = row.ends_at ? new Date(withZ(row.ends_at)).getTime() : NaN
  const minutes = Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
    ? Math.round((endMs - startMs) / 60000)
    : DEFAULT_MINUTES
  return {
    topic: (row.title ?? '').trim() || 'Event',
    startsAt: start.toISOString(),
    durationMinutes: minutes,
  }
}

function withZ(stored: string): string {
  const t = stored.trim()
  return /(?:Z|[+-]\d{2}:?\d{2})$/i.test(t) ? t : `${t}Z`
}
