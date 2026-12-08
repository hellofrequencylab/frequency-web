// LIVE-3245: the Travel theme is released. Every Space is offered it in the pickers and the create-a-Space look step, a published
// Travel site is served, and it carries what every public theme carries: a theme library entry, a share card, a builder preview
// sample and the sign-up page of a General kit. Fails on base, where Travel sits on the private list and is served to nobody.
import { readFileSync, existsSync } from 'node:fs'

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '')
const fail = []
const style = read('lib/theme/site-style.ts')
const state = read('lib/sites/editor/state.ts')
const library = read('lib/themes/library.ts')
const cards = read('lib/themes/share-cards.ts')
const preview = read('lib/create-space/preview-site.ts')
const registry = read('lib/sites/kits/registry.ts')
const join = read('lib/sites/kits/profile-variants.ts')
const chrome = read('lib/sites/travel-chrome.ts')
const manifest = existsSync('lib/themes/manifests/travel.manifest.json') ? JSON.parse(read('lib/themes/manifests/travel.manifest.json')) : {}

if (/RETIRED_FROM_PICKERS[^\n]*'travel'/.test(style) || /\n {2}travel: \[/.test(style)) fail.push('Travel still sits on a private list, so no Space is offered it')
if (!/WEBSITE_THEMES_LIVE[^\n]*'Travel'/.test(state)) fail.push('a published Travel site is not served')
if (manifest.offered !== true || !manifest.library) fail.push('the Travel manifest does not say the theme is offered with its library surfaces')
if (!/id: 'travel',\n\s+tagline: /.test(library) || !/travel: travelManifest/.test(library)) fail.push('the theme library has no Travel entry')
if (!/card\('travel', 'Travel'/.test(cards) || !existsSync('public/brand/theme-share/travel.jpg')) fail.push('Travel has no share card')
if (!/\n {2}travel: \{ links: /.test(preview)) fail.push('the builder preview has no Travel sample hero')
if (!/LOADERS\['travel-general'\][^\n]*withJoinPage/.test(registry) || !/theme === 'Travel'[\s\S]{0,400}TravelLetter/.test(join)) fail.push('the Travel General kit has no sign-up page in its own blocks')
if (!/TRAVEL_KIT_INDEX/.test(registry) || !/theme === 'Travel' \? TRAVEL_KIT_INDEX/.test(read('components/sites/editor/kit-library.tsx'))) fail.push('the editor kit library does not offer the Travel pages to a Space that switches to the theme')
if (!/OFF_MENU[^\n]*'join'/.test(chrome)) fail.push('the sign-up page would crowd the Travel menu')
if (fail.length) {
  console.error(fail.map((f) => `✗ ${f}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-3245: Travel is offered to every Space, its published sites are served, and it has a library entry, share card, preview sample and sign-up page')
