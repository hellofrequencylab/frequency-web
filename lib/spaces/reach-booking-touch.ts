import 'server-only'
import { getMyProfileId } from '@/lib/auth'
import { cookies, headers } from 'next/headers'
import { BOOKING_RESET } from '@/lib/consent/cookie-consent'
import { scanConsent } from '@/lib/qr/scan-attribution'
import { BOOKING_TOUCH, BOOKING_TOUCH_EVENT, verifiedBookingTouch } from '@/lib/qr/booking-touch'

// Run at initial placement, never on a payment callback, reschedule or email link.
// A held slot becomes countable only if the live booking row is later confirmed.
export async function recordBookingTouch(spaceId: string, bookingId: string) {
  try {
    const request = await headers()
    if (!scanConsent(request)) return
    if ((request.get('cookie') ?? '').split(';').some(c => c.trim().startsWith(BOOKING_RESET + '='))) return
    const prefix = BOOKING_TOUCH + '='
    const values = (request.get('cookie') ?? '').split(';').map(c => c.trim()).filter(c => c.startsWith(prefix))
    if (values.length !== 1) return
    const receipt = verifiedBookingTouch(values[0].slice(prefix.length), spaceId)
    if (!receipt || await getMyProfileId()) return
    const jar = await cookies()
    jar.delete(BOOKING_TOUCH)
    const { recordEngagementEvent } = await import('@/lib/engagement/events')
    await recordEngagementEvent({
      idempotencyKey: 'booking_touch:' + bookingId,
      eventType: BOOKING_TOUCH_EVENT,
      source: receipt.medium,
      actorProfileId: null,
      context: { spaceId, bookingId, codeId: receipt.codeId, at: receipt.at },
    })
  } catch {
    // A reporting failure cannot turn a successful reservation into a retry.
  }
}
