// A refunded shop order or donation tells both sides (owner ask 2026-11-27: "We should be able to
// easily manage and track"; project thread "Trace the House of Fates payment"). One row id per run:
//   LIVE-2561  the order and donation refund recorders tell the payer and the seller once per sale
//              they flipped; a lost dispute recorded as a refund stays quiet.
// Each check reads the code that decides the consequence (comments stripped).
import { readFileSync } from 'node:fs'

const id = process.argv[2]
const bad = []
const read = (f) => {
  try {
    return readFileSync(f, 'utf8')
  } catch {
    bad.push(`cannot read ${f}`)
    return ''
  }
}
const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

if (id === 'LIVE-2561') {
  const checkout = code(read('lib/commerce/checkout.ts'))
  const full = checkout.slice(checkout.indexOf('async function recordFullCommerceRefund('), checkout.indexOf('async function unwindFullCommerceRefund('))
  if (!full.includes('if (notify) await notifyOrderRefund(row.id)')) bad.push('a refunded order tells nobody')
  const closed = checkout.slice(checkout.indexOf('export async function recordCommerceDisputeClosed('))
  if (!/recordCommerceRefund\(paymentIntentId,[^\n]*notify: false[^\n]*notify: false/.test(closed)) bad.push('a lost dispute would be announced as a refund')
  const gifts = code(read('lib/billing/space-donation-checkout.ts'))
  const rec = gifts.slice(gifts.indexOf('async function recordSpaceDonationRefund('), gifts.indexOf('export async function refundSpaceDonation('))
  if (!rec.includes('await notifyDonationRefund(row.id)')) bad.push('a refunded donation tells nobody')
  const n = code(read('lib/billing/sale-refund-notify.ts'))
  if (!n.includes('sale-refund-payer:')) bad.push('the payer is not emailed about a refund (or the email is not deduped)')
  if (!n.includes('sale-refund-seller:')) bad.push('the seller is not emailed about a refund (or the email is not deduped)')
  if (!n.includes(".from('notifications').insert(")) bad.push('the seller gets no bell for a refund')
  if (!n.includes('isSuppressed(sale.guestEmail)')) bad.push('a guest address is mailed without the suppression check')
} else {
  bad.push(`unknown row ${id}`)
}

if (bad.length) {
  console.error(`${id}: FAIL\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log(`${id}: ok`)
