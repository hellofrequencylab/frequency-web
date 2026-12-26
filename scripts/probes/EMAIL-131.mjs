// EMAIL-131: a Space can follow up on an RSVP or a booking. Fails when either trigger is not offered, has no
// emitter wired at the place the moment happens, or the enrollment drops the moment's merge facts.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const types = read('lib/spaces/automation-types.ts')
const signals = read('lib/spaces/space-signals.ts')
const enroll = read('lib/spaces/drip-enroll.ts')
const rsvp = read('app/(main)/events/actions.ts')
const booking = read('lib/spaces/booking.ts')
const bad = []
for (const t of ['rsvp.created', 'booking.created']) {
  if (!new RegExp(`'${t.replace('.', '\\.')}',`).test(types)) bad.push(`${t} is not offered`)
  if (!signals.includes(`fireSpaceTrigger(input.spaceId, '${t}'`)) bad.push(`${t} has no emitter in space-signals`)
}
if (!/await signalSpaceRsvp\(/.test(rsvp)) bad.push('the RSVP action never signals a confirmed seat')
if (!/row\?\.status === 'going' && row\.approval_status !== 'pending'/.test(rsvp)) bad.push('an unconfirmed seat could start a follow-up')
if ((booking.match(/signalSpaceBooking\(/g) ?? []).length < 2) bad.push('booking signals are not wired for both members and guests')
if (!/\.\.\.\(context && Object\.keys\(context\)\.length \? \{ context \} : \{\}\)/.test(enroll)) bad.push('enrollment drops the moment context')
if (!read('lib/spaces/space-signals.test.ts').includes('EMAIL-131')) bad.push('the EMAIL-131 test is missing')
if (bad.length) {
  console.error('EMAIL-131: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-131: RSVPs and bookings start a Space follow-up, with the moment in the merge context')
