// LIVE-4287: Co-Work has its card on the /themes showcase, with its website, Spotlight and email pictures rendered from the
// real theme code in each of its three accents (Clay, Sea, Sun), its theme page shows Day and Night, and its Sun accent reads as
// text on the paper.
import { readFileSync, existsSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fail = []
const data = read('components/frequency/site/pages/themes/kit-showcase/data.ts')
const skins = read('components/frequency/site/pages/themes/kit-showcase/skins.ts')
const links = read('components/frequency/site/pages/themes/frequency-themes.tsx')
if (!/\{id:'cowork',label:'Co-Work',dir:'cowork'/.test(data) || !/"cowork":\[/.test(data)) fail.push('the showcase has no Co-Work card')
if (!/\n cowork:\(A:string,T:string\)=>/.test(skins) || !/\n cowork:\(A:string\)=>/.test(skins)) fail.push('the Co-Work card has no skin or decoration')
if (!/cowork: \{ theme: 'cowork', slug: 'cowork' \}/.test(links)) fail.push('the Co-Work card does not link its theme page')
for (const a of ['clay', 'sea', 'sun']) for (const s of ['site', 'spot', 'email']) for (const x of ['webp', 'sm.webp'])
  if (!existsSync(`public/themes-index/s/themes/cowork/shots/${a}-${s}.${x}`)) fail.push(`no ${a}-${s}.${x} picture`)
if (!existsSync('scripts/render/cowork-showcase.render.tsx')) fail.push('the pictures do not come from the real theme code')
for (const s of ['site', 'spot', 'email']) if (!existsSync(`public/brand/theme-pages/cowork/night/${s}.jpg`)) fail.push(`the theme page has no Night ${s} picture`)
if (!/cowork: \{[\s\S]*?night: true,[\s\S]*?\n  \},/.test(read('lib/themes/theme-feature-data.ts'))) fail.push('the Co-Work theme page offers no Day and Night switch')
if (!/gallery: 'cowork'/.test(read('scripts/theme-launch-check.mjs'))) fail.push('Co-Work is not in the theme launch check')
if (/day: \{ accent: '#F2B33D'/.test(read('lib/theme/cowork.ts'))) fail.push('Sun by day is too light to read on the paper')
if (fail.length) {
  console.error(fail.map((f) => `✗ ${f}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-4287: Co-Work has its /themes showcase card with pictures from the real theme code')
