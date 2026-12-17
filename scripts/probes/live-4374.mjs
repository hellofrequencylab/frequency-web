// LIVE-4374: Boutique is on the Own This Theme! list once offered (owner 2026-12-16 21:47Z: "For Sale: Craftsman Boutique"),
// like Craftsman (LIVE-4332). Before, Boutique was public but could not be bought outright.
import { readFileSync } from 'node:fs'

const sale = readFileSync('lib/theme/exclusive-sale.ts', 'utf8')
const sellable = (sale.match(/SELLABLE_THEMES[^=]*=\s*\[([^\]]*)\]/)?.[1] ?? '').match(/'([a-z-]+)'/g)?.map((s) => s.slice(1, -1)) ?? []
const lib = readFileSync('lib/theme/site-style.ts', 'utf8')
const fails = []
if (!sellable.includes('boutique')) fails.push('Boutique is not on the sale list')
if (sellable.includes('shear')) fails.push('Shear, a private theme, is on the sale list')
if (/RETIRED_FROM_PICKERS[^\n]*'boutique'/.test(lib)) fails.push('Boutique is still private, so it cannot be offered')
if (fails.length) {
  console.error('LIVE-4374 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4374: Boutique is public and on the Own This Theme! list; Shear never sells')
