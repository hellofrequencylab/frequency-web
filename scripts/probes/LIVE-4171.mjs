// LIVE-4171 probe: a guest who owes at the door can pay by card on their own phone. The scanner opens the
// event's own ticket checkout (so the money and receipt follow an online sale), shows it as a QR, and a
// paid holder's next scan checks them in. Cash stays a host tap.
import { readFileSync, existsSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-4171: ${m}`); process.exit(1) }
const read = (f) => { if (!existsSync(f)) fail(`${f} is missing`); return readFileSync(f, 'utf8') }

const actions = read('app/(main)/scan/door/[slug]/actions.ts')
const pay = actions.slice(actions.indexOf('export async function startDoorPayment('))
if (pay.length < 50) fail('there is no door card payment action')
if (!/const by = await authorize\(eventId\)/.test(pay)) fail('the door payment runs without the manager gate')
if (!/verdict\.kind !== 'owes'\) return/.test(pay)) fail('a door payment can open on a seat that owes nothing')
if (!/createTicketCheckout\(\{/.test(pay) || !/ui: 'hosted'/.test(pay)) fail('the door payment does not use the event ticket checkout')
if (!/renderQrSvg\(res\.url/.test(pay)) fail('the checkout is not shown as a QR for the guest')

const store = read('lib/events/ticket-pass-store.ts')
if (!/const viaOwn = ownTicket && ownToken \? await loadSeatPass\('ticket', ownTicket, ownToken\) : null\s+if \(viaOwn\) return viaOwn/.test(store) || !/paidOnline: true/.test(store)) fail('a paid door holder still reads as owing')
if (!/async function firstLiveTicketId\([\s\S]{0,420}?\.eq\('status', 'succeeded'\)\s+\.is\('refunded_at', null\)/.test(store)) fail('no check for a live ticket held by the RSVP holder')

const ui = read('components/events/door-scanner.tsx')
for (const label of ['Pay by card', 'They paid, check in', 'Paid cash, check in']) if (!ui.includes(label)) fail(`the scanner has no "${label}" button`)
if (!/startDoorPayment\(eventId, token\)/.test(ui)) fail('the Pay by card button does not open the payment')
if (!/Pay by card/.test(read('content/help/leading/tickets-and-door-check-in.md'))) fail('the help article does not explain card payment at the door')
console.log('LIVE-4171: a guest who owes pays by card on their own phone at the door, or the host takes cash')
