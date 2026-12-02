// LIVE-2667: through Dec 31, Space plan and Business of Community payments split 50/50 after Stripe's fee
// between the two partners' payout accounts, as each payment lands. Checks the consequence's wiring: the
// webhook tags and settles the right events, refunds and disputes move each half back, the cron pays a
// partner who was waiting, the cutoff is Dec 31 Pacific, and the pause switch is documented.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const lib = read('lib/billing/partner-split.ts')
if (!lib) bad.push('lib/billing/partner-split.ts is missing')
if (!lib.includes("endsAtMs: Date.parse('2027-01-01T08:00:00Z')")) bad.push('the cutoff is not Dec 31 11:59:59 PM Pacific')
if (!/source_transaction: charge\.id/.test(lib)) bad.push('the transfer is not funded by the charge it splits')
if (!/Math\.floor\(net \/ 2\)/.test(lib)) bad.push('the share is not half the net')
const hook = read('app/api/webhooks/stripe/route.ts')
for (const call of ['partnerSplitFromInvoice(', 'partnerSplitFromSession(s)', 'partnerSplitAfterChargeChange(charge.payment_intent)']) {
  if (!hook.includes(call)) bad.push(`the Stripe webhook does not call ${call}`)
}
if ((hook.match(/partnerSplitAfterChargeChange\(\(event\.data\.object as Stripe\.Dispute\)\.payment_intent\)/g) ?? []).length < 2) {
  bad.push('an opened and a closed dispute do not both re-settle the split')
}
if (!read('app/api/cron/reconcile-transfers/route.ts').includes('reconcilePartnerSplits(')) bad.push('the cron never pays a partner who was waiting')
if (!read('.env.example').includes('PARTNER_SPLIT_PAUSED=')) bad.push('.env.example does not list PARTNER_SPLIT_PAUSED')
if (!read('docs/RUNBOOKS.md').includes('## Partner split')) bad.push('RUNBOOKS has no Partner split section')
if (bad.length) {
  console.error('LIVE-2667: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-2667: 50/50 partner split wired from webhook and cron, cutoff Dec 31 Pacific, pause documented')
