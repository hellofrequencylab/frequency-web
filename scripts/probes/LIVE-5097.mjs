import assert from 'node:assert/strict'
import { loadProbeModule as load } from '../lib/probe-module.mjs'

const removed = []
let records = 0
const deps = {
  'next/headers': {
    cookies: async () => ({ delete: name => removed.push(name) }),
    headers: async () => new Headers({ cookie: 'fq_consent=granted; fq_booking_touch=old; fq_booking_reset=1' }),
  },
  'server-only': {},
  '@/lib/consent/cookie-consent': { BOOKING_RESET: 'fq_booking_reset' },
  '@/lib/auth': { getMyProfileId: async () => null },
  '@/lib/qr/scan-attribution': { scanConsent: () => true },
  '@/lib/qr/booking-touch': { BOOKING_TOUCH: 'fq_booking_touch', verifiedBookingTouch: () => ({ codeId: 'old', medium: 'qr', at: 1 }) },
  '@/lib/engagement/events': { recordEngagementEvent: async () => { records++ } },
}
await load('lib/spaces/reach-booking-touch.ts', deps).recordBookingTouch('space', 'booking')
assert.equal(records, 0, 'a regrant must not revive an earlier receipt')
removed.length = 0
await load('lib/consent/clear-booking-source.ts', deps).clearBookingSource()
assert.deepEqual(removed, ['fq_booking_touch', 'fq_booking_reset'])
