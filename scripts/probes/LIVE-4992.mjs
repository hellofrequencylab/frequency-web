// LIVE-4992: PayPal and Venmo checkout: buttons on the pay page, capture on the Space's PayPal account, signed webhook. Fails until app/api/webhooks/paypal/route.ts carries the marker below.
import { existsSync, readFileSync } from 'node:fs'
const file = 'app/api/webhooks/paypal/route.ts'
if (!existsSync(file) || !readFileSync(file, 'utf8').includes("verify-webhook-signature")) {
  console.error('LIVE-4992: ' + file + ' lacks verify-webhook-signature')
  process.exit(1)
}
console.log('LIVE-4992: built')
