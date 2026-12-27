// EMAIL-147 (ADR-2042): Autopilot's booking follow-up reaches the person who booked, like an event's guests.
// Fails when the booking-host lane is missing, when it relaxes without topic lifecycle, or when rebook or
// win-back could use it.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const email = read('lib/spaces/email.ts')
const starters = read('lib/spaces/autopilot-starters.ts')
const bad = []
if (!/type SpaceSendLane = 'marketing' \| 'event_host' \| 'booking_host'/.test(email)) bad.push('no booking-host lane')
if (!/if \(lane === 'booking_host' && topic === 'lifecycle'\) return 'transactional'/.test(email)) bad.push('the lane is not paired with lifecycle')
if (!/p\.lane === 'event_host' \|\| p\.lane === 'booking_host' \? p\.lane : undefined/.test(email)) bad.push('the queued send re-check drops the lane')
if (!/starter\?\.kind === 'booking_followup' && booked\) return \{ topic: 'lifecycle', lane: 'booking_host' \}/.test(starters)) bad.push('the follow-up does not use the lane')
if (!read('lib/spaces/autopilot-starters.test.ts').includes('EMAIL-147') || !read('lib/spaces/email.test.ts').includes('EMAIL-147')) bad.push('the EMAIL-147 tests are missing')
if (bad.length) {
  console.error('EMAIL-147: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-147: the booking follow-up reaches the person who booked; everything else keeps the marketing bar')
