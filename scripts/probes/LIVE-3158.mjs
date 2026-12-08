// LIVE-3158 (owner 2026-12-08): the interim 50/50 partner split is off and Feargal is out of it. The
// consequence: no Stripe event tags a new payment for splitting, no code path can transfer to Feargal, and
// a payment tagged while the split ran pays its whole net to Daniel's account (the cron tops it up).
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const lib = read('lib/billing/partner-split.ts')
if (!lib) bad.push('lib/billing/partner-split.ts is missing')
const code = lib.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*\*[\s\S]*?\*\//g, '')
if (/feargal|61579d99-a450-4e47-9f03-52ff5bb5ed99/i.test(code)) bad.push('Feargal is still a payee in the split code')
if (/paymentIntents\.update/.test(code)) bad.push('the split code still tags payments')
if (/net\s*\/\s*2/.test(code)) bad.push('a tagged payment still pays out only half its net')
if (/export async function partnerSplitFrom(Invoice|Session)/.test(code)) bad.push('a handler that joins new payments to the split still exists')
const hook = read('app/api/webhooks/stripe/route.ts')
if (/partnerSplitFrom(Invoice|Session)\(/.test(hook)) bad.push('the Stripe webhook still joins new payments to the split')
if (!read('docs/RUNBOOKS.md').includes('LIVE-3158')) bad.push('RUNBOOKS does not say the split is off')
if (bad.length) {
  console.error('LIVE-3158: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-3158: partner split off, Feargal removed, tagged payments settle in full to Daniel')
