// LIVE-3250 probe. Measures the consequence, not a file name:
// 1. Every billing portal session names Frequency's own portal configuration (the live Stripe account has none
//    saved, so a session without one is refused and nobody can update a card or cancel).
// 2. That configuration never lets the portal switch plans (a Founding Year is `trialing` until 2028).
// 3. A Space that already bills, or a member already in the Crew, cannot open a second subscription checkout.
import { readFileSync, existsSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fails = []

const cfg = read('lib/billing/portal-config.ts')
if (!cfg) fails.push('lib/billing/portal-config.ts is missing')
if (cfg && !/subscription_update:\s*\{\s*enabled:\s*false\s*\}/.test(cfg)) fails.push('the portal configuration may switch plans')
if (cfg && !/mode:\s*'at_period_end'/.test(cfg)) fails.push('portal cancel is not at period end')

for (const f of ['lib/billing/checkout.ts', 'lib/billing/space-plan-checkout.ts']) {
  const s = read(f)
  const n = (s.match(/billingPortal\.sessions\.create\(/g) || []).length
  const named = (s.match(/billingPortal\.sessions\.create\(\{[^}]*configuration/gs) || []).length
  if (n === 0) fails.push(`${f} opens no portal`)
  if (named < n) fails.push(`${f} opens a portal without Frequency's configuration`)
}

const plan = read('lib/billing/space-plan-checkout.ts')
const body = plan.slice(plan.indexOf('export async function createSpaceLoadoutCheckout'))
if (!/spaceHasLiveSubscription\(spaceId\)/.test(body.slice(0, 2500))) fails.push('the Space plan checkout does not refuse a Space that already bills')

const up = read('app/(main)/upgrade/actions.ts')
if (!/memberHasLiveCrewSubscription\(/.test(up)) fails.push('the Crew checkout does not refuse a member already paying for Crew')

if (fails.length) {
  console.error('LIVE-3250: ' + fails.join('; '))
  process.exit(1)
}
console.log('LIVE-3250: portal configured, plan switching off in the portal, second subscriptions refused')
