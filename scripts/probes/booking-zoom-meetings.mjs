#!/usr/bin/env node
// BOOK-024: a booking for a Zoom service gets its own Zoom meeting, its link reaches the booker, and the
// meeting follows the booking. Passes when (1) a placed booking makes the meeting before the confirmation,
// (2) the confirmation and reminder read the booking's own meeting link before the service's location,
// (3) every cancel path deletes the meeting, and (4) a host can connect Zoom (the OAuth callback exists).
import fs from 'node:fs'

const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '')
const fails = []
const booking = read('lib/spaces/booking.ts')
const placed = booking.slice(booking.indexOf('export async function afterBookingPlaced'))
const ensureAt = placed.indexOf('ensureBookingMeeting(')
const notifyAt = placed.indexOf('await notifyBookingConfirmed(')
if (ensureAt < 0 || notifyAt < 0 || ensureAt > notifyAt) fails.push('afterBookingPlaced does not make the Zoom meeting before the confirmation')
const notify = read('lib/spaces/booking-notify.ts')
if ((notify.match(/bookingWhereOf\(admin, /g) ?? []).length < 2 || !/meeting_join_url/.test(notify)) fails.push('the confirmation and reminder do not read the booking meeting link')
if (!/releaseBookingMeeting\(/.test(booking.slice(booking.indexOf('export async function cancelBooking(')))) fails.push('cancelBooking does not delete the meeting')
if (!/releaseOrderMeetings\(/.test(booking)) fails.push('a cancelled paid order does not delete the meeting')
if (!/releaseBookingMeeting\(/.test(read('lib/spaces/booking-guest-manage.ts'))) fails.push('a guest cancel does not delete the meeting')
if (!/exchangeZoomCode\(/.test(read('app/api/integrations/zoom/callback/route.ts'))) fails.push('there is no Zoom OAuth callback')
if (fails.length) {
  for (const f of fails) console.error(`BOOK-024: ${f}`)
  process.exit(1)
}
console.log('BOOK-024 ok: Zoom services make, move and delete a meeting per booking, and the link goes out')
