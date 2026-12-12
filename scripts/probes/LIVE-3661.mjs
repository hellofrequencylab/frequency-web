// LIVE-3661: a Business of Community buyer can put the $398 toward a Founding Year by January 31 (owner card
// 2026-12-11, "Credit $398 thru Jan 31"). The Founding Year checkout reads the buyer's unused course order and takes
// the course price off the Year's one-time line, and the Founder record keeps the order id so it is used once.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []

const credit = read('lib/courses/boc-credit.ts')
if (!/export const BOC_CREDIT_CENTS = 39800\b/.test(credit)) bad.push('no $398 credit constant')
if (!credit.includes("Date.parse('2027-02-01T08:00:00Z')")) bad.push('the credit does not close at the end of January 31 Pacific')
if (!credit.includes('meta->founding_year->>')) bad.push('the credit does not check whether the order was already used')

const checkout = read('lib/billing/space-plan-checkout.ts')
if (!checkout.includes('bocCreditOrderFor(db, space.owner_profile_id)')) bad.push('the Founding Year checkout does not look for a course credit')
if (!checkout.includes('unit_amount: yearCents')) bad.push('the Founding Year line does not use the credited amount')
if (!checkout.includes('metadata[BOC_CREDIT_METADATA_KEY] = creditOrder')) bad.push('the session does not carry the credited order')

const record = read('lib/billing/founding-year-record.ts')
if (!record.includes('boc_credit_order: meta[BOC_CREDIT_METADATA_KEY]')) bad.push('the Founder record does not keep the credited order')

if (bad.length) {
  console.error('LIVE-3661 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3661 PASS')
