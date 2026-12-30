// LIVE-4989: a card claim on a health-line order never lapses on a timer, and Bitcoin checkout refuses an order
// that already holds any NMI transaction (claim or bound). Fails while health-pay.ts still has CLAIM_TTL_MS.
import { readFileSync } from 'node:fs'
const src = readFileSync('lib/commerce/health-pay.ts', 'utf8')
const bad = []
if (src.includes('CLAIM_TTL_MS')) bad.push('a card claim still lapses after CLAIM_TTL_MS')
if (!src.includes('function holdsCardPayment')) bad.push('no holdsCardPayment guard for the Bitcoin branch')
if (bad.length) {
  console.error('LIVE-4989: ' + bad.join(' | '))
  process.exit(1)
}
console.log('LIVE-4989: built')
