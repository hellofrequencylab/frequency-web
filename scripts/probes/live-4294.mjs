// LIVE-4294: Alloy has its card on the /themes showcase with real pictures for every metal, and the theme launch gate checks it.
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const fails = []
const data = read('components/frequency/site/pages/themes/kit-showcase/data.ts')
if (!/\{id:'alloy',label:'Alloy',dir:'alloy'/.test(data)) fails.push('no Alloy card in the showcase data')
if (!/"alloy":\["/.test(data)) fails.push('no Alloy sample on the Space page mock')
if (!/\n alloy:\(A:string,T:string\)=>/.test(read('components/frequency/site/pages/themes/kit-showcase/skins.ts'))) fails.push('no Alloy skin')
if (!/alloy: \{ theme: 'alloy', slug: 'alloy' \}/.test(read('components/frequency/site/pages/themes/frequency-themes.tsx'))) fails.push('the card links nowhere')
for (const metal of ['copper', 'brass', 'steel']) for (const s of ['site', 'spot', 'email']) for (const ext of ['webp', 'sm.webp']) {
  if (!existsSync(`public/themes-index/s/themes/alloy/shots/${metal}-${s}.${ext}`)) fails.push(`no ${metal}-${s}.${ext}`)
}
if (!/gallery: 'alloy'/.test(read('scripts/theme-launch-check.mjs'))) fails.push('the theme launch gate does not check Alloy')
if (fails.length) {
  console.error('LIVE-4294 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4294: Alloy has its /themes showcase card with real pictures for copper, brass and steel')
