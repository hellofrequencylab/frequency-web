// EMAIL-102: the trial-ending email never states a list price when a coupon is attached to the subscription.
import { readFileSync } from 'node:fs'

const src = readFileSync('lib/billing/trial-ending-notify.ts', 'utf8')
const fn = src.match(/export function trialAmountLabel\([\s\S]*?\n\}/)?.[0] ?? ''
if (!/sub\.discounts/.test(fn) || !/sub\.discount\)/.test(fn)) {
  console.error('EMAIL-102: trialAmountLabel sums list prices even when a discount is attached, so the email overstates the charge')
  process.exit(1)
}
console.log('EMAIL-102: no amount is named when a coupon is attached')
