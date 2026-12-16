#!/usr/bin/env node
// LIVE-4344: Celestial has its card on the /themes showcase (kit-showcase), linked to its own page and builder kit, with a website,
// Spotlight and email picture (and phone copies) for gilt and each of the four seasons. Fails while the showcase has no Celestial card.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => readFileSync(p, 'utf8')
const fail = []
if (!/\{id:'celestial',label:'Celestial'/.test(read('components/frequency/site/pages/themes/kit-showcase/data.ts'))) fail.push('no Celestial card in the showcase data')
const skins = read('components/frequency/site/pages/themes/kit-showcase/skins.ts')
if ((skins.match(/^ celestial:\(A:string/gm) ?? []).length !== 2) fail.push('Celestial has no showcase skin and decoration')
if (!/celestial: \{ theme: 'celestial', slug: 'celestial' \}/.test(read('components/frequency/site/pages/themes/frequency-themes.tsx'))) fail.push('the card does not link the theme page')
for (const a of ['gilt', 'spring', 'summer', 'autumn', 'winter']) for (const s of ['site', 'spot', 'email']) for (const ext of ['webp', 'sm.webp']) {
  if (!existsSync(`public/themes-index/s/themes/celestial/shots/${a}-${s}.${ext}`)) fail.push(`missing showcase picture ${a}-${s}.${ext}`)
}
if (fail.length) {
  console.error(`LIVE-4344 FAIL:\n  ${fail.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-4344 ok: Celestial has its /themes card with pictures for every accent')
