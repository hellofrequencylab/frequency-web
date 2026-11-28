// A chargeback is announced when it opens (owner ask 2026-11-27: "Double check our full system and
// figure out best practice"; project thread "Trace the House of Fates payment"). One row per run:
//   LIVE-2552  charge.dispute.created tells staff and the seller, for tickets, donations and orders.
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

if (id === 'LIVE-2552') {
  const route = code(read('app/api/webhooks/stripe/route.ts'))
  if (!/case 'charge\.dispute\.created':[\s\S]{0,200}notifyChargeDisputeOpened\(/.test(route)) bad.push('the webhook does nothing when a dispute opens')
  const n = code(read('lib/billing/dispute-notify.ts'))
  for (const t of ['event_tickets', 'space_donations', 'commerce_orders']) {
    if (!n.includes(`.from('${t}')`)) bad.push(`a disputed charge is never matched to ${t}`)
  }
  if (!n.includes(".in('web_role', ['admin', 'janitor'])")) bad.push('staff are not told about an open dispute')
  if (!n.includes('dispute-opened-seller:')) bad.push('the seller is not emailed about an open dispute (or the email is not deduped)')
  const href = code(read('lib/notifications/href.ts'))
  if (!href.includes('/admin/payments?q=')) bad.push('the staff bell does not open the payment in the finder')
} else {
  bad.push(`unknown row ${id}`)
}

if (bad.length) {
  console.error(`${id}: FAIL\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log(`${id}: ok`)
