// LIVE-3136: the Space Shop tab lists its catalog in the Marketplace's own cards (FqSpaceShopBody):
// the storefront banner, then Products, Services and Tickets, with the Market's Buy or Message to buy
// verdict, and no tools row, area bar or spotlight. The publish and feature gates are unchanged.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const failures = []
const page = read('app/(main)/spaces/[slug]/(profile)/shop/page.tsx')
const body = read('components/frequency/members/marketplace/space-shop.tsx')
const grid = read('components/frequency/members/marketplace/item-grid.tsx')
const css = read('app/themes/frequency/members-market.css')
if (!/<FqSpaceShopBody\b/.test(page) || !/marketCardFacts\(items\)/.test(page)) failures.push('the Shop tab does not draw the Marketplace cards with the Market checkout verdict')
if (!/storefront\.published/.test(page) || !/spaceFunctionEnabled/.test(page) || !/listPublicSpaceCatalog/.test(page)) failures.push('the Shop tab lost its publish, feature or public-catalog gate')
if (!/tools=\{false\}/.test(body) || /spotlight:\s*true/.test(body) || !/marketCard\(/.test(body)) failures.push('the Shop body is not one seller shelf of Marketplace cards')
if (!/tools\?: boolean/.test(grid)) failures.push('the grid cannot hide its tools row')
if (!/\.mk-shop-banner\{/.test(css) || !/\.fqm-market\.mk-shop::before\{content:none\}/.test(css)) failures.push('no Shop banner style, or the sand canvas covers the Space theme')
if (failures.length) {
  console.error('LIVE-3136: ' + failures.join('; '))
  process.exit(1)
}
console.log('ok: Space Shop tab on the Marketplace cards')
