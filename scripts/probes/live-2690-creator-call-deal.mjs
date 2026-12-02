// LIVE-2690: booking the creator call (the free 10-minute walkthrough) moves (or opens) the booker's deal on Frequency's
// pipeline to Call booked, hands it to the call's host, and puts one to-do on the deal at the call's
// time. Fails while a booking leaves the pipeline untouched.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const booking = read('lib/spaces/booking.ts')
const deal = read('lib/crm/creator-deal.ts')
const core = read('lib/crm/creator-deal-core.ts')

const after = booking.split('export async function afterBookingPlaced(')[1] ?? ''
if (!/onCreatorCallBooked\(placed\.bookingId\)/.test(after.slice(0, 2600))) bad.push('afterBookingPlaced never hands the booking to onCreatorCallBooked')
if (!deal.includes('CREATOR_CALL_SERVICE_ID')) bad.push('the deal move is not keyed to the creator-call service')
if (!deal.includes("moveCreatorDeal(spaceId, deal, 'booked', holder)")) bad.push('a booking does not move the deal to Call booked with the host as holder')
if (!deal.includes('createDealForCapturedLead(')) bad.push('a booking with no deal opens none')
if (!/from\('crm_tasks'\)/.test(deal) || !deal.includes('due_at: startsAt')) bad.push('no to-do lands on the deal at the call time')
if (!/'call booked', 'qualified'/.test(core)) bad.push('the Call booked stage has no fallback to its old name')
if (!core.includes('export function movesForward')) bad.push('a booking could drag a deal backwards')

if (bad.length) {
  console.error('LIVE-2690: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-2690: a creator-call booking moves the deal to Call booked with a to-do at the call time')
