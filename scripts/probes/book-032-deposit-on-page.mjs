// BOOK-032 probe. A paid booking's deposit (the Space Book page and a Market service) is taken on the page, with
// the same card form as a ticket, and settles from the page; an on-page session (no url) never releases the hold.
import { readFileSync, existsSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fails = []
const lib = read('lib/spaces/booking.ts')
const dep = lib.slice(lib.indexOf('export async function startServiceDeposit'), lib.indexOf('export async function releasePendingHold'))
if (!/ui:\s*opts\?\.forceHosted \? 'hosted' : onPageCheckoutAvailable\(\) \? 'elements' : 'hosted'/.test(dep)) fails.push('the Space deposit never asks for the on-page form')
if (/!checkout\.url \|\| !checkout\.orderId/.test(dep)) fails.push('an on-page Space deposit (no url) releases its own hold')
const svc = read('app/(main)/(marketplace)/market/service-actions.ts')
if (!/ui:\s*opts\?\.forceHosted/.test(svc)) fails.push('the Market service booking never asks for the on-page form')
if (/!checkout\.url \|\| !checkout\.orderId/.test(svc)) fails.push('an on-page Market booking (no url) releases its own hold')
for (const f of ['components/spaces/booking-picker.tsx', 'components/marketplace/service-booking-picker.tsx']) {
  const s = read(f)
  if (!/<CheckoutPanel/.test(s)) fails.push(`${f} has no on-page card form`)
  if (!/settleCommerceOrderAction\(/.test(s)) fails.push(`${f} never settles the paid booking from the page`)
}
if (fails.length) {
  console.error('BOOK-032: ' + fails.join('; '))
  process.exit(1)
}
console.log('BOOK-032: booking deposits are paid and settled on the page')
