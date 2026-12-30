import 'server-only'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { signingSecret } from '@/lib/signing-secret'

// A short-lived source receipt, not a visitor identifier. The scan route issues it
// only to guests who allowed attribution. Never use this for rewards or access.
export const BOOKING_TOUCH = 'fq_booking_touch'
export const BOOKING_TOUCH_SECONDS = 24 * 60 * 60
export const BOOKING_TOUCH_EVENT = 'space.booking_touch'

type Receipt = { spaceId: string; codeId: string; medium: 'qr' | 'nfc'; at: number }

function stamp(body: string) {
  const key = signingSecret('booking-touch', ['EVENT_INVITE_SECRET', 'BETA_CONFIRM_SECRET', 'UNSUBSCRIBE_SECRET'])
  return createHmac('sha256', key).update('booking-touch:').update(body).digest('base64url')
}

export function bookingTouchReceipt(spaceId: string, codeId: string, medium: Receipt['medium']) {
  try {
    const body = Buffer.from(JSON.stringify({ spaceId, codeId, medium, at: Date.now() })).toString('base64url')
    return body + '.' + stamp(body)
  } catch {
    // An unavailable analytics key must not prevent a visitor following the code.
    return null
  }
}

export function verifiedBookingTouch(value: string, spaceId: string): Receipt | null {
  try {
    if (value.length > 512) return null
    const [body, signature, extra] = value.split('.')
    if (!body || !signature || extra !== undefined) return null
    const actual = Buffer.from(signature)
    const expected = Buffer.from(stamp(body))
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null
    const receipt: Receipt = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
    const age = Date.now() - receipt.at
    if (!spaceId || receipt.spaceId !== spaceId || !receipt.codeId ||
      !['qr', 'nfc'].includes(receipt.medium) || !Number.isSafeInteger(receipt.at) ||
      age < 0 || age > BOOKING_TOUCH_SECONDS * 1000) return null
    return receipt
  } catch {
    return null
  }
}
