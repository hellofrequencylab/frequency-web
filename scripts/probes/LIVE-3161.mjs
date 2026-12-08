// LIVE-3161: the Marketplace keeps the member shell's left menu rail. The sand canvas sits on the kit
// root (under the wash, the header and both rails), never as a fixed full-screen layer inside the page
// column, which painted over the left rail (live /market, 2026-12-07). The Market's spotlight kicker
// leads with "Featured" and its price and pill sit together, as the design draws them.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const failures = []
const css = read('app/themes/frequency/members-market.css')
const grid = read('components/frequency/members/marketplace/item-grid.tsx')
const body = read('components/frequency/members/marketplace/marketplace-body.tsx')
if (/\.fqm-market[^{]*::?before\{[^}]*position:\s*fixed/.test(css)) failures.push('a fixed layer inside the Marketplace column covers the shell rails')
if (!/\[data-kit="members"\]:has\(\.fqm-market:not\(\.mk-shop\)\)\{background:var\(--fq-sand-50\)\}/.test(css)) failures.push('the sand canvas is not on the kit root')
if (!/spotLead\?: string/.test(grid) || !/spotLead: 'Featured'/.test(body)) failures.push('the Market spotlight kicker does not lead with Featured')
if (!/\.fe-spot \.fe-foot\{[^}]*justify-content:flex-start/.test(css)) failures.push('the spotlight price and pill are pushed apart')
if (failures.length) {
  console.error('LIVE-3161: ' + failures.join('; '))
  process.exit(1)
}
console.log('ok: Marketplace keeps the left menu rail, canvas on the kit root')
