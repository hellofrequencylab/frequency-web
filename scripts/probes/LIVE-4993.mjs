// LIVE-4993: refund health-line card and PayPal orders from the Orders tab, on the Space's own account. Fails until the refund module routes both gateways.
import { existsSync, readFileSync } from 'node:fs'
const file = 'lib/commerce/providers/off-stripe-refund.ts'
const src = existsSync(file) ? readFileSync(file, 'utf8') : ''
if (!src.includes('refundCardSale') || !src.includes('refundPayPalOrder') || !src.includes('gateway_refund')) {
  console.error('LIVE-4993: ' + file + ' does not refund card and PayPal orders behind a one-refund marker')
  process.exit(1)
}
console.log('LIVE-4993: built')
