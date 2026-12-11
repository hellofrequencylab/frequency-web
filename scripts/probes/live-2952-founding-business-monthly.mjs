// LIVE-2952: the monthly Founding Business (owner card 2026-12-02). Consequences, read from source:
// monthly Business checkout holds its first charge to the paid year's start with a card taken now; the
// claim holds a Founder seat, the first paid invoice makes the Founder real, and a claim that ends unpaid
// gives the seat back; /pricing and the plan box state the offer from one sentence.
import { readFileSync } from 'node:fs'

const read = (f) => readFileSync(f, 'utf8')
const bad = []
const rules = read('lib/billing/founding-month.ts')
const record = read('lib/billing/founding-month-record.ts')
const checkout = read('lib/billing/space-plan-checkout.ts')
const hook = read('app/api/webhooks/stripe/route.ts')
const seats = read('lib/billing/founder-seats.ts')

if (!/foundingMonthApplies\(\{ plan: loadout\.plan, interval, baseLocked \}\)/.test(checkout)) bad.push('the checkout does not decide the monthly Founding Business')
if (!/trial_end: foundingMonthFirstChargeUnix\(\)/.test(checkout) || !/payment_method_collection: 'always'/.test(checkout)) bad.push('the monthly Founding Business does not take a card and hold the charge to February 1')
if (!/firstChargeAt: FOUNDING_YEAR\.yearStartsAt/.test(rules)) bad.push('the first charge is not the paid year start')
for (const fn of ['recordFoundingMonthFromSession', 'activateFoundingMonthFromInvoice', 'releaseFoundingMonthOnCancel'])
  if (!new RegExp(`await ${fn}\\(`).test(hook)) bad.push(`the webhook does not call ${fn}`)
if (!/status: 'lapsed', meta: \{ \.\.\.oldMeta, founding_month: \{ \.\.\.claim, released_at: now \} \}/.test(record)) bad.push('an unpaid cancel does not give the seat back')
if (!/founding_year: \{\s*plan: 'business'/.test(record)) bad.push('the first payment does not write the Founding Year record the perks read')
if (!/founderSeatInstant\(r\.meta\)/.test(seats) || !/meta->founding_month\.not\.is\.null/.test(seats)) bad.push('the seat count does not include live monthly claims')
// Since the owner card of 2026-12-11 ("Founding Year only, rest below") the Founding Business is stated on the Business
// card's Monthly side, read off FOUNDING_MONTH, not in the hero or closer.
if (!/FOUNDING_MONTH\.freeThroughLabel/.test(read('components/frequency/site/pages/pricing/frequency-pricing.tsx'))) bad.push('/pricing does not state the Founding Business')
if (!/month: foundingMonthNote\(\)/.test(read('lib/pricing/member-pricing.ts'))) bad.push('the plan box does not state the Founding Business on Monthly')

if (bad.length) {
  console.error(`LIVE-2952 fails:\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('LIVE-2952 holds: monthly Business is the Founding Business while it sells, on the 150 seats, with the seat given back on an unpaid cancel.')
