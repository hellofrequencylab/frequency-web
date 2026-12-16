// LIVE-4286: the Co-Work theme is released. Every Space is offered it in the pickers and the create-a-Space look step, a
// published Co-Work site is served, and it carries what every public theme carries: a theme library entry (/themes/cowork),
// a share card, a builder preview sample and its kit email set. Fails on base, where Co-Work does not exist or is held back.
import { readFileSync, existsSync } from 'node:fs'

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '')
const fail = []
const style = read('lib/theme/site-style.ts')
const state = read('lib/sites/editor/state.ts')
const library = read('lib/themes/library.ts')
const cards = read('lib/themes/share-cards.ts')
const preview = read('lib/create-space/preview-site.ts')
const parts = read('lib/themes/four-parts.test.ts')
const manifest = existsSync('lib/themes/manifests/cowork.manifest.json') ? JSON.parse(read('lib/themes/manifests/cowork.manifest.json')) : {}

if (!/id: 'cowork',\s*label: 'Co-Work'/.test(style)) fail.push('there is no Co-Work theme')
if (/RETIRED_FROM_PICKERS[^\n]*'cowork'/.test(style) || /\n {2}cowork: \[/.test(style)) fail.push('Co-Work still sits on a private list, so no Space is offered it')
if (!/WEBSITE_THEMES_LIVE[^\n]*'CoWork'/.test(state)) fail.push('a published Co-Work site is not served')
if (manifest.offered !== true || !manifest.library) fail.push('the Co-Work manifest does not say the theme is offered with its library surfaces')
if (!/id: 'cowork',\n\s+tagline: /.test(library) || !/cowork: coworkManifest/.test(library)) fail.push('the theme library has no Co-Work entry')
if (!/card\('cowork', 'Co-Work'/.test(cards) || !existsSync('public/brand/theme-share/cowork.jpg')) fail.push('Co-Work has no share card')
if (!/\n {2}cowork: \{ links: /.test(preview)) fail.push('the builder preview has no Co-Work sample hero')
if (!/cowork: 'cowork-'/.test(parts)) fail.push('the four-part guard does not name the Co-Work emails')
if (fail.length) {
  console.error(fail.map((f) => `✗ ${f}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-4286: Co-Work is offered to every Space, its published sites are served, and it has a library entry, share card and preview sample')
