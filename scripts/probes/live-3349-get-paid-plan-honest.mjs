// LIVE-3349: the Get paid page of a free Space listed memberships, bookings, shop and tickets as "Ready once payouts are
// on". A free Space sells nothing (selling starts at Business, ADR-1709), so turning payouts on would never open them.
// Fails while the money paths ignore what the plan sells.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const body = read('app/(main)/spaces/[slug]/settings/payments/payments-body.tsx')
const economy = read('components/frequency/admin/pages/economy/economy-body.tsx')
if (!/'needs_plan'/.test(body) || !/!planSells \? 'needs_plan'/.test(body)) bad.push('the money paths do not check what the plan sells')
if (!/Opens on the Business plan/.test(body)) bad.push('the payments page has no plan line')
if (!/needs_plan:/.test(economy)) bad.push('the console economy page has no plan line')

if (bad.length) {
  console.error('LIVE-3349 FAIL:\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3349 ok: Get paid says what a free Space needs before it can sell')
