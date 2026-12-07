// LIVE-3138: the operator Marketplace page follows the redesign's §8 where the admin family allows: the
// "Operator · Marketplace" kicker and "Keep the market honest." line, the hidden-area sentence, the live
// finder's fee strip with Edit in Pricing (read from resolvedNetworkRate, never typed), and the queue
// empties "Nothing waiting here.". The family title stays "Market" (SCAN-1447).
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const failures = []
const page = read('app/(main)/admin/marketplace/page.tsx')
if (!/eyebrow="Operator · Marketplace"/.test(page) || !/Keep the market honest\./.test(page)) failures.push('the operator head is not the redesign')
if (!/is hidden from members\. Only operators can see it\./.test(page)) failures.push('a hidden area does not say who can see it')
if (!/resolvedNetworkRate\(\)/.test(page) || !/data-finder-fee/.test(page) || !/Edit in Pricing/.test(page) || !/href="\/admin\/pricing"/.test(page)) failures.push('no live finder fee strip with Edit in Pricing')
for (const q of ['reports', 'disputes']) if (!/title="Nothing waiting here\."/.test(read(`app/(main)/admin/marketplace/${q}/page.tsx`))) failures.push(`the ${q} queue empty is not "Nothing waiting here."`)
if (failures.length) {
  console.error('LIVE-3138: ' + failures.join('; '))
  process.exit(1)
}
console.log('ok: operator Marketplace page on the redesign')
