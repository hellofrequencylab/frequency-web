// LIVE-4332: Craftsman is offered. It has a Workshop starter kit (six pages of neutral sample copy on generic photos), it is in
// the website pickers and the /themes library with a share card, it has no private sites, and Own This Theme! may sell it
// (owner 2026-12-16: "For Sale: Craftsman").
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => readFileSync(f, 'utf8')
const fails = []
const kit = existsSync('lib/sites/kits/craftsman-site.ts') ? read('lib/sites/kits/craftsman-site.ts') : ''
if (!/id: 'craftsman-general'/.test(kit)) fails.push('no Craftsman starter kit')
if (/aiden|tyack|redwood-forest|\/sites\/aiden-tyack/i.test(kit)) fails.push('the Craftsman kit carries client content')
if (!/'craftsman-general'/.test(read('lib/sites/kits/registry.ts'))) fails.push('the kit is not registered')
if (!/Craftsman: CRAFTSMAN_KIT_INDEX/.test(read('components/sites/editor/kit-library.tsx'))) fails.push('the editor kit library does not offer it')
const style = read('lib/theme/site-style.ts')
const retired = style.match(/const RETIRED_FROM_PICKERS[^\n]*/)?.[0] ?? ''
if (/'craftsman'/.test(retired)) fails.push('Craftsman is still held back from the pickers')
if (/^\s+craftsman: \[/m.test(style)) fails.push('Craftsman still has a private site list')
if (!/'Craftsman', 'FreeHuman'\]\)/.test(read('lib/sites/editor/state.ts'))) fails.push('a published Craftsman site does not render live')
if (!/id: 'craftsman',\s*\n\s*tagline:/.test(read('lib/themes/library.ts'))) fails.push('no /themes library entry')
if (!/card\('craftsman'/.test(read('lib/themes/share-cards.ts')) || !existsSync('public/brand/theme-share/craftsman.jpg')) fails.push('no share card')
if (!/SELLABLE_THEMES[^\n]*'craftsman'/.test(read('lib/theme/exclusive-sale.ts'))) fails.push('Own This Theme! does not sell Craftsman')
if (fails.length) {
  console.error('LIVE-4332 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4332: Craftsman is offered with its Workshop kit, in the library and on sale')
