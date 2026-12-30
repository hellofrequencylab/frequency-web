// LIVE-4991: PayPal connect: a Space links its own PayPal business account through PayPal seller onboarding. Fails until lib/commerce/providers/paypal.ts carries the marker below.
import { existsSync, readFileSync } from 'node:fs'
const file = 'lib/commerce/providers/paypal.ts'
if (!existsSync(file) || !readFileSync(file, 'utf8').includes("partner-referrals")) {
  console.error('LIVE-4991: ' + file + ' lacks partner-referrals')
  process.exit(1)
}
console.log('LIVE-4991: built')
