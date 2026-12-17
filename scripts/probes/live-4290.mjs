// LIVE-4290: Alloy, the generic twin of the private forge theme (owner 2026-12-16: "full generic design systems for the
// theme that anyone can use in the theme store", "duplicate themes with the full kit"). This step registers it held back
// with its tokens and metal dial, the editor contract, Looks, manifest, core token map, canvas skin and setup previews.
// The website kit, Spotlight and emails are LIVE-4291; the release (picker, library, /themes) is LIVE-4292.
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const fails = []
const style = read('lib/theme/site-style.ts')
if (!/\| 'alloy'/.test(style) || !/id: 'alloy',/.test(style)) fails.push('Alloy is not a registered site theme')
const alloy = read('lib/theme/alloy.ts')
if (!/data-ca-metal/.test(alloy) || !/brass/.test(alloy) || !/steel/.test(alloy)) fails.push('no metal dial (copper, brass, steel)')
if (!/id: 'alloy', editor: 'Alloy'/.test(read('lib/theme/mega-theme.ts'))) fails.push('Alloy is not a Mega Theme')
const contract = JSON.parse(read('lib/sites/editor/theme-contract.json') || '{"themes":{}}').themes.Alloy
if (!contract?.accents?.brass || !contract?.accents?.steel) fails.push('editor contract has no Alloy metals')
const schema = JSON.parse(read('lib/themes/editor-schema2.json') || '{}').alloy
if ((schema?.looks ?? []).length < 3) fails.push('editor offers no Alloy Looks')
if (!existsSync('lib/themes/manifests/alloy.manifest.json')) fails.push('no Alloy manifest')
if (!JSON.parse(read('lib/theme/block-contract-map.json') || '{"themes":{}}').themes.alloy) fails.push('no core token map for Alloy')
if (!/theme === 'alloy'/.test(read('components/sites/site-skin-css.ts'))) fails.push('the editor canvas has no Alloy skin')
if (!/alloy: \{\s*\n\s*hero: '\/sites\/alloy\/samples\//.test(read('lib/create-space/preview-site.ts'))) fails.push('setup previews borrow another kit\'s pictures')
// Held back until its release (LIVE-4293), then public: never a half state, offered to no one yet off the private list.
const released = /'Alloy'/.test(read('lib/sites/editor/state.ts').match(/WEBSITE_THEMES_LIVE[^\n]*/)?.[0] ?? '') && !/RETIRED_FROM_PICKERS[^\n]*'alloy'/.test(style)
if (!/alloy: \[\]/.test(style) && !released) fails.push('Alloy is neither held back nor released')
if (fails.length) {
  console.error('LIVE-4290 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4290: Alloy is registered with its tokens, metals and editor contract (held back until release)')
