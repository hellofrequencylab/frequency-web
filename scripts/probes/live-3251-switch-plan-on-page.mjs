// LIVE-3251 probe. A paying Space switches plan or interval on its own subscription, on Frequency:
// the pricing box quotes and confirms the switch (never the portal, which cannot switch plans since LIVE-3250,
// and never a second checkout); an upgrade is paid before it is granted; a Founder is refused.
import { readFileSync, existsSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fails = []
const change = read('lib/billing/space-plan-change.ts')
if (!change) fails.push('lib/billing/space-plan-change.ts is missing')
if (change && !/payment_behavior:\s*'error_if_incomplete'/.test(change)) fails.push('an upgrade can be granted on an unpaid invoice')
if (change && !/FOUNDING_YEAR_METADATA_KEY\]/.test(change)) fails.push('a Founder can switch against their held year')
if (change && !/subscriptions\.update\(/.test(change)) fails.push('the switch does not change the existing subscription')

const box = read('components/pricing/member-pricing-box.tsx')
if (/openSpaceBillingPortal/.test(box)) fails.push('the pricing box still sends a paying Space to the portal, which cannot switch plans')
if (!/applySpacePlanChangeAction/.test(box) || !/quoteSpacePlanChangeAction/.test(box)) fails.push('the pricing box cannot quote and confirm a switch')
if (!/Switch to yearly/.test(box)) fails.push('a paying monthly Space cannot move to yearly')

if (fails.length) {
  console.error('LIVE-3251: ' + fails.join('; '))
  process.exit(1)
}
console.log('LIVE-3251: paying Spaces switch plan and interval on the page, upgrades paid first, Founders refused')
