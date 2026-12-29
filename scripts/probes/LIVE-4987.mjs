// LIVE-4987: Get paid lists every way a buyer can pay, read from the owner's Stripe capabilities.
// Fails while the page has no "Ways people can pay you" band or the mapping module is missing.
import { existsSync, readFileSync } from 'node:fs'
const bad = []
const body = readFileSync('app/(main)/spaces/[slug]/settings/payments/payments-body.tsx', 'utf8')
if (!/Ways people can pay you/.test(body) || !/PaymentWaysBand/.test(body)) bad.push('no Ways people can pay you band')
const lib = 'lib/billing/payment-ways.ts'
if (!existsSync(lib)) bad.push('no lib/billing/payment-ways.ts')
else {
  const s = readFileSync(lib, 'utf8')
  for (const c of ['cashapp_payments', 'affirm_payments', 'klarna_payments', 'crypto_payments', 'us_bank_account_ach_payments']) {
    if (!s.includes(c)) bad.push(`payment-ways does not map ${c}`)
  }
  if (!/=== 'active'/.test(s)) bad.push('a way shows on without an active capability')
}
if (!/Ways people can pay you/.test(readFileSync('content/help/spaces/get-paid.md', 'utf8'))) bad.push('help get-paid.md does not explain it')
if (bad.length) {
  console.error('LIVE-4987: ' + bad.join(' | '))
  process.exit(1)
}
console.log('LIVE-4987: Get paid shows the ways people can pay')
