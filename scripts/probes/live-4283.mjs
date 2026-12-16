// LIVE-4283: Co-Work, the public duplicate of the private Meld theme (owner 2026-12-16: "duplicate themes with the full
// kit, available in the theme store"). This row registers the theme, its skin, accents and six editable kit pages.
// It stays held private until the release row flips it into the library.
import { readFileSync, existsSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const style = read('lib/theme/site-style.ts')
const mega = read('lib/theme/mega-theme.ts')
const skins = read('components/sites/site-skin-css.ts')
const registry = read('lib/sites/kits/registry.ts')
const kit = read('lib/sites/kits/cowork-variants.ts')
const css = read('components/sites/cowork-css.ts')
const fails = []
if (!/id: 'cowork',\s*label: 'Co-Work'/.test(style)) fails.push('no Co-Work site theme')
if (!/id: 'cowork', editor: 'CoWork', site: 'cowork'/.test(mega)) fails.push('no Co-Work mega theme')
if (!/cowork: FREQUENCY_PAGE_CSS \+ COWORK_CSS/.test(skins)) fails.push('no Co-Work skin on hosted pages')
if (!/'cowork-general'/.test(registry)) fails.push('no Co-Work kit in the registry')
if (!css.includes('[data-house-theme="cowork"]') && !/toCowork/.test(css)) fails.push('skin not scoped to Co-Work')
const copy = kit.split('\n').filter((l) => !l.trimStart().startsWith('//')).join('\n')
if (/meld|royal temple|meldco/i.test(copy)) fails.push('kit pages carry Meld or Royal Temple content')
for (const slug of ['home', 'ways', 'about', 'find', 'join', 'host']) if (!new RegExp(`slug: '${slug}'`).test(kit)) fails.push(`kit has no ${slug} page`)
if (fails.length) {
  console.error('LIVE-4283 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4283: Co-Work theme registered with its skin, accents and six kit pages')
