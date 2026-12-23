// Cancelling a paid booking gives the money back (owner ask 2026-11-27: "Double check our full
// system and figure out best practice"; project thread "Trace the House of Fates payment").
//   LIVE-2567  cancelBooking refunds the order behind a paid booking: by the cancellation policy
//              when the buyer cancels, in full when the Space cancels, and says so when it fails.
// Each check reads the code that decides the consequence (comments stripped).
import { readFileSync } from 'node:fs'

const id = process.argv[2]
const bad = []
const read = (f) => {
  try {
    return readFileSync(f, 'utf8')
  } catch {
    bad.push(`cannot read ${f}`)
    return ''
  }
}
const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

if (id === 'LIVE-2567') {
  const booking = code(read('lib/spaces/booking.ts'))
  const cancel = booking.slice(booking.indexOf('export async function cancelBooking('), booking.indexOf('export async function cancelBooking(') + 9000)
  if (!cancel.includes('await refundCancelledBooking(bookingId, orderId, !isBooker || isAdmin)') || !booking.includes('await settleBookingRefund(bookingId, orderId, sellerCancelled)')) bad.push('cancelling a paid booking keeps the money')
  if (!cancel.includes('if (refund.error) return { cancelled: true, error: refund.error }')) bad.push('a refund that fails after a cancel is reported as a clean cancel')
  const refund = code(read('lib/commerce/booking-refund.ts'))
  if (!/const target = bySpace \? p\.paid : computeBookingRefundCents\(/.test(refund)) bad.push('a cancel by the Space would charge the buyer the no-show fee')
  const checkout = code(read('lib/commerce/checkout.ts'))
  if (!/alreadyRefunded > 0 \|\| opts\.ignorePolicy\s*\?\s*null/.test(checkout)) bad.push('ignorePolicy does not skip the cancellation policy')
} else {
  bad.push(`unknown row ${id}`)
}

if (bad.length) {
  console.error(`${id}: FAIL\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log(`${id}: ok`)
