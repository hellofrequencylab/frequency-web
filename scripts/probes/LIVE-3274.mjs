// LIVE-3274: Frequency's own walkthrough confirms at booking. Fails when a walkthrough guest booking still
// waits on the email click, when the picker cannot tell a standing booking from a hold, or when other
// services stop holding for the email (SCAN-834 stays for every other host).
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(p, 'utf8')
const bad = []
const b = read('lib/spaces/booking.ts')
const fn = b.slice(b.indexOf('export async function createGuestBooking('), b.indexOf('function mintGuestConfirmToken'))
if (!/function confirmsAtBooking\(serviceTypeId: string \| null\): boolean \{\s*return serviceTypeId === CREATOR_CALL_SERVICE_ID/.test(b)) {
  bad.push('no rule that the walkthrough service confirms at booking')
}
const at = fn.indexOf('if (confirmsAtBooking(serviceTypeId))')
const holdMail = fn.indexOf('notifyGuestBookingHold')
if (at < 0 || holdMail < 0 || at > holdMail) bad.push('the walkthrough still sends the hold email before confirming')
if (!/confirmGuestBooking\(hold\.token, space\.id\)/.test(fn)) bad.push('the walkthrough does not confirm through the same compare-and-set as the email link')
if (!/return ok\(\{ confirmed: true \}\)/.test(fn) || !/return ok\(\{ confirmed: false \}\)/.test(fn)) bad.push('createGuestBooking does not say whether the booking stands or is held')
if (!/GUEST_HOLD_MINUTES \* 60000/.test(fn)) bad.push('the 30 minute hold is gone for other services')
const picker = read('components/spaces/booking-picker.tsx')
if (!/setGuestConfirmed\(result\.data\.confirmed\)/.test(picker)) bad.push('the picker still tells a confirmed walkthrough guest to check their email')

if (bad.length) {
  console.error('LIVE-3274: ' + bad.join(' | '))
  process.exit(1)
}
console.log('LIVE-3274 ok: the Frequency walkthrough confirms at booking; other services keep the email check')
