// LIVE-4205: an unclaimed listing (no RSVP, LIVE-3252) no longer shows an "RSVP" button at the top of the signed-out
// event page; it says "Remind me" and jumps to the box that offers the reminder (LIVE-3546).
import { readFileSync } from 'node:fs'

const body = readFileSync('components/frequency/members/event/public-event-body.tsx', 'utf8')
const page = readFileSync('app/(public)/events/[slug]/page.tsx', 'utf8')
const fails = []
if (!/href="#rsvp">\s*<FqIcon name="event" \/>\s*\{rsvpLabel\}/.test(body)) fails.push('the top button still prints a fixed RSVP label')
if (!/rsvpLabel=\{listed && !hasEnded \? 'Remind me' : undefined\}/.test(page)) fails.push('the share page does not relabel the top button on a listing')
if (fails.length) {
  console.error('LIVE-4205 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('LIVE-4205 ok: unclaimed listings say Remind me at the top, not RSVP')
