// LIVE-4142 probe: a Collective bought on the Space plan trial gets The Business of Community seat when its first
// payment clears (owner 2026-12-16). The checkout session of a trial charges $0, so the session recorder never
// seats it; the paid invoice must, on the Stripe webhook's invoice.paid path.
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-4142: ${m}`); process.exit(1) }
const rec = readFileSync('lib/billing/founding-year-record.ts', 'utf8')
const fn = rec.match(/export async function recordCollectiveCourseSeatFromInvoice\([\s\S]*?\n\}\n/)?.[0]
if (!fn) fail('no recorder seats a Collective from its paid invoice')
if (!/amount_paid/.test(fn)) fail('the invoice recorder does not require money to have been paid')
if (!/subscription_details\?\.metadata/.test(fn)) fail('the invoice recorder does not read the subscription plan')
if (!/'collective'/.test(fn) || !/'nonprofit_collective'/.test(fn)) fail('the invoice recorder does not cover both Collective plans')
if (!/isFoundingYearMetadata\(meta\)/.test(fn)) fail('the invoice recorder does not skip Founding Year subscriptions')
if (!/enrolFoundingYearInBoc\(meta\.space_id, paidAt\)/.test(fn)) fail('the seat is not judged by the time the invoice was paid')
const hook = readFileSync('app/api/webhooks/stripe/route.ts', 'utf8')
const paid = hook.match(/case 'invoice\.paid': \{([\s\S]*?)break/)?.[1] ?? ''
if (!/recordCollectiveCourseSeatFromInvoice\(event\.data\.object as Stripe\.Invoice\)/.test(paid)) fail('invoice.paid does not seat a Collective')
console.log('LIVE-4142: a Collective trial gets its course seat when the first payment clears')
