// LIVE-4990: PayPal and Venmo seam: orders and payment accounts accept the paypal gateway. Fails until supabase/migrations/20270408100000_paypal_payments.sql carries the marker below.
import { existsSync, readFileSync } from 'node:fs'
const file = 'supabase/migrations/20270408100000_paypal_payments.sql'
if (!existsSync(file) || !readFileSync(file, 'utf8').includes("'opennode', 'paypal'") || !readFileSync(file, 'utf8').includes("'nmi', 'opennode', 'paypal'")) {
  console.error('LIVE-4990: ' + file + ' lacks the paypal gateway in both lists')
  process.exit(1)
}
console.log('LIVE-4990: built')
