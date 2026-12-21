// BOOK-035: whoever books a walkthrough can be reached in one tap. Fails when a booking question cannot be a
// phone number, when the owner's bookings list does not link the guest's email and phone, or when the owner's
// "New booking" and "Booking request" emails do not print the booker's email and phone.
import { readFileSync } from 'node:fs'
const read = (p) => readFileSync(p, 'utf8')
const bad = []
const booking = read('lib/spaces/booking.ts')
const format = read('lib/spaces/booking-format.ts')
const picker = read('components/spaces/booking-picker.tsx')
const list = read('components/spaces/booking-owner-list.tsx')
const notify = read('lib/spaces/booking-notify.ts')
const email = read('lib/email.ts')
if (!/type: 'short' \| 'long' \| 'phone'/.test(booking)) bad.push('no phone question type')
if (!/q\.type === 'phone' && val && !isCallableNumber\(val\)/.test(booking)) bad.push('a phone answer is not checked at booking')
if (!/export function telHref/.test(format)) bad.push('no tel link helper')
if (!/type: 'tel', inputMode: 'tel'/.test(picker)) bad.push('the phone question does not open the number pad')
if (!/href=\{`mailto:\$\{b\.guestEmail\}`\}/.test(list)) bad.push('the bookings list does not link the email')
if (!/isPhoneAnswer\(a\) && telHref\(a\.value\)/.test(list)) bad.push('the bookings list does not link the phone')
if (!/contact,\n/.test(notify) || !/answers,\n/.test(notify)) bad.push('the owner emails are not given the contact')
if (!/bookerContactHtml\(p\.contact\)/.test(email) || !/<strong>Email:<\/strong> <a href="mailto:/.test(email)) bad.push('the New booking email does not print the email and phone')
if (bad.length) {
  console.error('BOOK-035: ' + bad.join(' | '))
  process.exit(1)
}
console.log('BOOK-035: phone and email reach the owner in one tap')
