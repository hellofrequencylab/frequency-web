// LIVE-3015: the free walkthrough books on the branded Frequency Space (hq), never the blank root Space, and an
// old /spaces/frequency/book link redirects there with its query.
import { readFileSync } from 'node:fs'

const bad = []
const call = readFileSync('lib/events/creator-call.ts', 'utf8')
const page = readFileSync('app/(main)/spaces/[slug]/(profile)/book/page.tsx', 'utf8')
const concierge = readFileSync('lib/concierge/creator-concierge.ts', 'utf8')
if (!/export const CREATOR_CALL_BOOKING_SLUG = 'hq'/.test(call)) bad.push('the walkthrough booking slug is not the branded hq Space')
if (!/export function rootBookingRedirect\([\s\S]*?bookingSlug: string = CREATOR_CALL_BOOKING_SLUG/.test(call)) bad.push('the root booking redirect does not default to the branded Space')
if (!/if \(slug === ROOT_SPACE_SLUG\) redirect\(rootBookingRedirect\(/.test(page)) bad.push('/spaces/frequency/book still renders the blank root Space')
if (!/eq\('slug', CREATOR_CALL_BOOKING_SLUG\)/.test(concierge)) bad.push('the concierge checks for a booked call on the wrong Space')
if (bad.length) {
  console.error('LIVE-3015: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-3015: the walkthrough books on the branded Frequency Space and old root links redirect there')
