// LIVE-3137: the Shop console's redesign moments. A Space below Business reads the upgrade moment
// ("Take payment on your listings", equal trial and Keep it free) in place of the payout prompt, with the
// regular price struck beside the Founder price and the saving spelled out; each catalog item says where
// it shows; each single-seller order says where it came from and what the seller keeps.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const failures = []
const page = read('app/(main)/spaces/[slug]/settings/shop/page.tsx')
const shopUp = read('components/spaces/shop/shop-upgrade-moment.tsx')
const moment = read('components/pricing/upgrade-moment.tsx')
const offer = read('lib/pricing/business-offer.ts')
const catalog = read('app/(main)/spaces/[slug]/settings/shop/catalog-tab.tsx')
const orders = read('app/(main)/spaces/[slug]/settings/shop/orders-tab.tsx')
if (!/spaceCanTakePayments\(space\.id/.test(page) || !/<ShopUpgradeMoment\b/.test(page) || !/!upgrade && activeTab !== 'storefront'/.test(page)) failures.push('the console does not swap the payout prompt for the upgrade moment below Business')
if (!/Take payment on your listings/.test(shopUp) || !/Payouts to your bank through Stripe/.test(shopUp)) failures.push('the console upgrade moment has no Shop copy')
if (!/monthlyListCents/.test(offer) || !/<s>\{usd\(list\)\}<\/s>/.test(moment) || !/You save \{usd\(list - offer\.monthlyCents\)\}/.test(moment)) failures.push('the upgrade price line does not strike the regular price and spell out the saving')
if (!/function whereItShows\(/.test(catalog) || !/On your Shop tab and in the Market/.test(catalog) || !/Shows as Message to buy/.test(catalog)) failures.push('catalog items do not say where they show')
if (!/function orderSource\(/.test(orders) || !/Your audience · 0% fee/.test(orders) || !/You keep \{usd\(/.test(orders)) failures.push('console orders do not show their source and what the seller keeps')
if (failures.length) {
  console.error('LIVE-3137: ' + failures.join('; '))
  process.exit(1)
}
console.log('ok: Shop console redesign moments in place')
