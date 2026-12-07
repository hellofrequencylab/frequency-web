// LIVE-3127: the Marketplace index pages wear the 2026-12-07 redesign (area bar, tips, .fe cards,
// inquiry listings marked Message to buy). Static read, no render (probe CPU ceiling).
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const failures = []
const grid = read('components/frequency/members/marketplace/item-grid.tsx')
const nav = read('components/frequency/members/marketplace/area-nav.tsx')
const card = read('components/frequency/members/marketplace/market-card.ts')
const facts = read('lib/commerce/market-cards.ts')
const layout = read('app/(main)/(marketplace)/layout.tsx')
const css = read('app/themes/frequency/members-market.css')

if (!/className="fe fe-card"/.test(grid) || !/className="fe fe-poster"/.test(grid) || !/fe fe-spot/.test(grid)) failures.push('the grid does not draw the design system .fe card, poster and spotlight')
if (!/mk-areas-pill/.test(nav) || !/FqAreaTip/.test(nav)) failures.push('the area bar or the area tip is missing')
if (!/'Message to buy', 'out'/.test(card)) failures.push('an inquiry listing is not marked Message to buy')
if (!/spacePaymentsVerdict\(id, \{ also: 'space_storefront' \}\)/.test(facts)) failures.push('card checkout verdict does not mirror the listing page payments gate')
if (!/className="fqm-market"/.test(layout) || !css.includes('.fqm-market{--fq-text-strong:var(--fq-ink-2)')) failures.push('the warm Marketplace scope is not applied')
if (/\$\{[^}]*\}[^`]*Buy · \$/.test(card)) failures.push('a card pill carries a price')

if (failures.length) {
  for (const f of failures) console.error(`LIVE-3127: ${f}`)
  process.exit(1)
}
console.log('LIVE-3127: Marketplace index pages are on the redesign')
