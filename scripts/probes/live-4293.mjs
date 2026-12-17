// LIVE-4293: Alloy, the generic twin of the private forge theme, is released to every Space: in the pickers and the
// library, live in the website editor, with a share card and a theme page of real Day and Night pictures. Never for sale.
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const fails = []
const style = read('lib/theme/site-style.ts')
if (/RETIRED_FROM_PICKERS[^\n]*'alloy'/.test(style) || /\n  alloy: \[/.test(style)) fails.push('Alloy is still private')
if (!/WEBSITE_THEMES_LIVE[^\n]*'Alloy'/.test(read('lib/sites/editor/state.ts'))) fails.push('the website editor does not publish Alloy')
if (!/id: 'alloy',/.test(read('lib/themes/library.ts'))) fails.push('no library entry')
if (!/card\('alloy'/.test(read('lib/themes/share-cards.ts')) || !existsSync('public/brand/theme-share/alloy.jpg')) fails.push('no share card')
if (!/\n  alloy: \{\n    id: 'alloy',/.test(read('lib/themes/theme-feature-data.ts'))) fails.push('no theme page entry')
for (const f of ['site', 'spot', 'email', 'spacedesk', 'night/site', 'night/spot', 'night/email']) if (!existsSync(`public/brand/theme-pages/alloy/${f}.jpg`)) fails.push(`no ${f} picture`)
if (/'alloy'/.test(read('lib/theme/exclusive-sale.ts'))) fails.push('Alloy is on the Own This Theme list (owner: not for sale)')
if (fails.length) {
  console.error('LIVE-4293 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4293: Alloy is released with its library entry, share card and real theme page pictures (not for sale)')
