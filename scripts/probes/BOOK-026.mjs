// BOOK-026: every booking reaches its owner and host by email AND on the bell (owner 2026-12-04, after a
// walkthrough guest's confirm email bounced and nobody heard about the booking: "I also want to have an email
// notification sent to me, as well as put a notification in my notifications on the site itself").
// Fails on the tree before: a website guest's hold mailed only the guest, so the owner heard nothing until the
// guest clicked, and no booking ever rang the bell. Checks the consequence: the hold calls the owner/host notice,
// that notice emails with the guest's address and rings the bell, a confirmed booking rings the bell too, and the
// bell row opens the Space's bookings list. BOOK-029 (2026-12-08): the row now stores the Space uuid (reference_id is a
// uuid column), so a uuid lands on /spaces/operating and a legacy slug row still opens the bookings list.
import { readFileSync } from 'node:fs'

const r = (f) => readFileSync(f, 'utf8')
const bad = []
const booking = r('lib/spaces/booking.ts')
const notify = r('lib/spaces/booking-notify.ts')
const registry = r('lib/notifications/registry.ts')
const href = r('lib/notifications/href.ts')
const email = r('lib/email.ts')
const hold = booking.slice(booking.indexOf('export async function createGuestBooking'), booking.indexOf('function mintGuestConfirmToken'))
const confirmFn = booking.slice(booking.indexOf('export async function confirmGuestBooking'), booking.indexOf('export async function validateAndPlaceBooking'))
if (!/afterBookingPlaced\(space, \{[\s\S]*?hostProfileId,\s*\}\)/.test(confirmFn)) bad.push("a guest's confirm click does not tell the host")
if (!/notifyHostsBookingRequested\(/.test(hold)) bad.push('a guest hold does not tell the owner and host')
const req = notify.slice(notify.indexOf('export async function notifyHostsBookingRequested'))
if (!/sendBookingRequestOwnerEmail\(/.test(req) || !/guestEmail: ctx\.guest\.email/.test(req)) bad.push('the hold notice does not email the owner with the guest address')
if (!/ringBookingBell\(teamId, \{\s*kind: 'requested'/.test(req)) bad.push('the hold notice does not ring the bell')
const conf = notify.slice(notify.indexOf('export async function notifyBookingConfirmed'), notify.indexOf('async function ringBookingBell'))
if (!/ringBookingBell\(teamId, \{\s*kind: 'confirmed'/.test(conf)) bad.push('a confirmed booking does not ring the owner bell')
if (!/'booking\.owner': \{\s*event: 'booking\.owner',\s*category: 'lifecycle',\s*channels: \['inapp'\]/.test(registry)) bad.push('no in-app registry row for booking notices')
if (!/case 'booking':\s*return id(?: && !UUID_RE\.test\(id\))? \? `\/spaces\/\$\{id\}\/settings\/offerings\?tab=bookings`/.test(href)) bad.push('the bell row does not open the bookings list')
if (!/export async function sendBookingRequestOwnerEmail/.test(email)) bad.push('no owner booking-request email')
if (bad.length) {
  console.error(bad.map((x) => `✗ ${x}`).join('\n'))
  process.exit(1)
}
console.log('✓ BOOK-026: a guest hold and a confirmed booking both reach the owner and host by email and on the bell')
