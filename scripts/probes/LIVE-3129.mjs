// LIVE-3129: Market, Classifieds and Housing listings wear the redesigned listing page (gallery,
// sticky buy panel, "Where your money goes" read from the operator rate, More from the seller).
// Static read, no render (probe CPU ceiling).
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const failures = []
const tpl = read('components/frequency/members/marketplace/listing-detail.tsx')
const layout = read('components/frequency/members/marketplace/listing-layout.tsx')
const market = read('app/(public)/market/[id]/page.tsx')

if (!/<FqListingPage/.test(tpl) || !/<ListingQna/.test(tpl) || !/<JsonLd/.test(tpl)) failures.push('the listing template is not the redesigned page with Questions and JSON-LD')
if (!/export function FqMoneyNote/.test(layout) || !/Where your money goes/.test(layout)) failures.push('no Where your money goes disclosure')
if (!/resolvedNetworkRate\(\)/.test(market) || !/spaceNetworkBps\(/.test(market)) failures.push('the money note does not read the operator take rate')
if (/finder's fee of 10%|capped at \$20/.test(market + layout)) failures.push('the finder\'s fee is typed into copy instead of read from pricing_settings')
if (!/money=\{money\}/.test(market) || !/const money = canCheckout \?/.test(market)) failures.push('the money note is not limited to listings that can check out')
if (!/redirect\(journeyMemberPath\(/.test(market)) failures.push('a Journey product no longer redirects to its one sales page')
if (!/More from \$\{sellerName\}/.test(market)) failures.push('no More from the seller rows')

if (failures.length) {
  console.error('LIVE-3129: ' + failures.join('; '))
  process.exit(1)
}
console.log('ok: listing pages wear the redesign, money note reads the operator rate')
