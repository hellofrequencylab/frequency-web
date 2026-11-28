// A Space owner sees their payouts on the Get paid page (owner ask 2026-11-27: "We should be able to
// easily manage and track"; project thread "Trace the House of Fates payment"). One row id per run:
//   LIVE-2565  the page reads the next payout, the balance and recent payouts from the owner's
//              connected account, and shows them to the owner and staff only.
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

if (id === 'LIVE-2565') {
  const connect = code(read('lib/billing/connect.ts'))
  if (!connect.includes('stripe.payouts.list(')) bad.push('payouts are not read from Stripe')
  if (!connect.includes('stripe.balance.retrieve(')) bad.push('the balance waiting to pay out is not read')
  if (!/stripeAccount: accountId/.test(connect)) bad.push('the read is not scoped to the connected account')
  const page = code(read('components/frequency/admin/pages/economy/economy-body.tsx'))
  if (!page.includes('getPayoutSummary(ownerId)')) bad.push('the Get paid page does not read payouts')
  if (!page.includes('viewerProfileId === ownerId')) bad.push('a manager who is not the owner could see the owner’s payout account')
  if (page.includes('<Kpi label="Next payout" value={EMPTY} />')) bad.push('Next payout is still a blank')
  if (!page.includes('aria-label="Payouts"')) bad.push('recent payouts are not listed')
} else {
  bad.push(`unknown row ${id}`)
}

if (bad.length) {
  console.error(`${id}: FAIL\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log(`${id}: ok`)
