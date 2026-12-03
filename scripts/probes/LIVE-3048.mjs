// LIVE-3048 (funnel scan 2026-12-03): every plan checkout that is not a Founding seat (Collective monthly, Network,
// Business once the offer closes) sent subscription_data.proration_behavior with no billing_cycle_anchor, which
// Stripe refuses, so no session opened. The Founding Business receipt never named its first charge date or how to
// cancel, and the Business card's fine print offered a 14-day trial and a finder's fee beside the Founding offer.
import { readFileSync } from 'node:fs'

const read = (f) => readFileSync(f, 'utf8')
const bad = []
const checkout = read('lib/billing/space-plan-checkout.ts')
if (/trial_period_days: trialDays, proration_behavior/.test(checkout) || /\{ metadata, proration_behavior/.test(checkout)) {
  bad.push('the plain plan checkout still sends proration_behavior, which Stripe refuses without a billing_cycle_anchor')
}
const receipt = read('lib/billing/subscription-receipt.ts')
if (!receipt.includes('isFoundingMonthMetadata(opts.sub.metadata)') || !receipt.includes("label: 'First charge'")) {
  bad.push('the Founding Business receipt does not name its first charge')
}
const page = read('components/frequency/site/pages/pricing/frequency-pricing.tsx')
if (!page.includes('view.fine = [`Your own people:')) bad.push('the Founding Business card still prints the ordinary trial and fee fine print')

if (!read('components/frequency/site/pages/create-space/create-space-studio.tsx').includes('foundingClaim ? foundingSeatLine()')) bad.push('the builder a Founding Business claim lands on does not mention the seat')

if (bad.length) {
  console.error(`LIVE-3048 open:\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-3048 holds: plain plan checkouts open, the Founding Business receipt names the first charge, and the card fine print matches the offer.')
