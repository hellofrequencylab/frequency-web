// THE DOOR SHIFT PASS. The server signs one when it opens the scanner for someone who runs the event, and
// every scan taken offline carries it. An offline scan admits only when BOTH hold: it was taken during a
// genuine shift, and the sender still runs the event when it arrives. The pass alone grants nothing.
//
//   in the shift, still runs the event     processed
//   in the shift, access ended since       kept for a manager, admits nobody
//   outside the shift                      kept for a manager, admits nobody
//   no genuine pass for this person        refused, and the phone keeps the scan
//
// The scan time comes from the phone, so it can only hold a scan back or let the live check decide.

// Pure except for the HMAC key, which is domain-separated from the ticket pass that shares it.

import { createHmac, timingSafeEqual } from 'crypto'
import { signingSecret } from '@/lib/signing-secret'

const SHIFT_MS = 12 * 3_600_000
/** A phone's clock may run a little behind the server's. */
const SKEW_MS = 5 * 60_000
/** How long after it opened, someone whose access ended may still send a shift's scans for review. */
const LATE_MS = 7 * 86_400_000
const SHAPE = /^([0-9a-f]{32})\.([0-9a-f]{32})\.(\d{10})\.([A-Za-z0-9_-]{22})$/

const compact = (id: string) => id.replace(/-/g, '').toLowerCase()

function mac(event: string, profile: string, issued: string): string {
  return createHmac('sha256', signingSecret('door-shift', ['TICKET_PASS_SECRET', 'UNSUBSCRIBE_SECRET']))
    .update(`door-shift:v1:${event}:${profile}:${issued}`)
    .digest()
    .subarray(0, 16)
    .toString('base64url')
}

export function signDoorShift(eventId: string, profileId: string, now: Date = new Date()): string {
  const [e, p, at] = [compact(eventId), compact(profileId), String(Math.floor(now.getTime() / 1000))]
  return `${e}.${p}.${at}.${mac(e, p, at)}`
}

type ShiftRuling = 'process' | 'shift_revoked' | 'shift_expired' | 'refuse'

export function judgeShift(input: {
  runsDoorNow: boolean
  shift: string | null
  eventId: string
  profileId: string
  scannedAt: Date
  now?: Date
}): ShiftRuling {
  const m = SHAPE.exec(input.shift ?? '')
  if (!m || m[1] !== compact(input.eventId) || m[2] !== compact(input.profileId)) return 'refuse'
  const want = Buffer.from(mac(m[1], m[2], m[3]))
  const got = Buffer.from(m[4])
  if (want.length !== got.length || !timingSafeEqual(want, got)) return 'refuse'
  const opened = Number(m[3]) * 1000
  if (!input.runsDoorNow && (input.now ?? new Date()).getTime() > opened + LATE_MS) return 'refuse'
  const at = input.scannedAt.getTime()
  if (at < opened - SKEW_MS || at > opened + SHIFT_MS) return 'shift_expired'
  return input.runsDoorNow ? 'process' : 'shift_revoked'
}
