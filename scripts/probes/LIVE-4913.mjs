// LIVE-4913: a Travel Space's Spotlight shows its real gift card and products. Fails while the Spotlight content hard-codes
// no gift and no shop, while no catalog is read for it, or while the website and the Spotlight pick gift cards by two rules.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const page = read('lib/spotlight/travel-space-page.ts')
if (/^\s*gift: null,\s*$/m.test(page) || /^\s*shop: \[\],\s*$/m.test(page)) bad.push('the Space Travel Spotlight still hard-codes no gift card and no shop')
if (!/need === 'giftCards' \? !!gift/.test(page) || !/fn\.id === 'gift'\) return gift\?\.href/.test(page)) bad.push('the gift door does not open on a real gift card')
if (!/export function travelShopRows\(/.test(read('lib/sites/travel-live-from.ts'))) bad.push('no shared gift card and product rule')
if (!/travelShopRows\(products\)/.test(read('components/spotlight/travel-kit-layouts.tsx'))) bad.push('the Spotlight live read does not use the shared rule')
if (!/listPublicSpaceCatalog\(space\.id\)/.test(read('components/spotlight/space-spotlight.tsx'))) bad.push('the Space Spotlight reads no catalog for Travel')
if (bad.length) {
  console.error('LIVE-4913: ' + bad.join(' | '))
  process.exit(1)
}
console.log('LIVE-4913: the Travel Space Spotlight shows its real gift card and products, by the website rule')
