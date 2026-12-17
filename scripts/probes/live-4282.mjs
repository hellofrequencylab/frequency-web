// LIVE-4282: Boutique, the public twin of Shear, is released to every Space: off the private set, in the theme library with its
// manifest offered, a General starter kit on its Theme tab and theme page, a Spotlight preset, a share card, a card on the /themes
// showcase, and a real rendered picture in every slot of /themes/boutique (no "picture on the way"). Shear stays private.
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const fails = []
const style = read('lib/theme/site-style.ts')
const retired = style.match(/RETIRED_FROM_PICKERS[^\n]*new Set\(\[([^\]]*)\]/)?.[1] ?? ''
if (/'boutique'/.test(retired) || !/'shear'/.test(retired)) fails.push('Boutique is still private, or Shear is no longer private')
if (/^\s*boutique: \[\],/m.test(style)) fails.push('Boutique still has an empty private-site entry')
if (!/id: 'boutique',/.test(read('lib/themes/library.ts'))) fails.push('Boutique has no library entry')
if (!/"offered": true/.test(read('lib/themes/manifests/boutique.manifest.json'))) fails.push('the Boutique manifest is not offered')
if (!/LOADERS\['boutique-general'\]/.test(read('lib/sites/kits/registry.ts'))) fails.push('Boutique has no General starter kit')
if (!/Boutique: BOUTIQUE_KIT_INDEX/.test(read('components/sites/editor/kit-library.tsx'))) fails.push('the Theme tab lists no Boutique kit')
if (!/id: 'boutique', label: 'Boutique'/.test(read('lib/spotlight/theme.ts'))) fails.push('Boutique has no Spotlight preset')
if (!/card\('boutique'/.test(read('lib/themes/share-cards.ts'))) fails.push('Boutique has no share card')
if (!/\{id:'boutique',label:'Boutique'/.test(read('components/frequency/site/pages/themes/kit-showcase/data.ts'))) fails.push('Boutique has no card on the /themes showcase')
const ready = read('lib/themes/library-assets.ts')
for (const slot of ['kit', 'website', 'spotlight', 'email', 'space']) {
  if (!ready.includes(`'boutique/${slot}'`) || !existsSync(`public/themes/boutique/${slot}.webp`)) fails.push(`/themes/boutique has no ${slot} picture`)
}
if (fails.length) {
  console.error('LIVE-4282 FAIL\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4282 ok: Boutique is public with its library entry, kit, preset, share card, showcase card and every picture')
