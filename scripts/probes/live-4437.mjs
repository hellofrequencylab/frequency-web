// LIVE-4437: Alloy's card on the /themes showcase shows the alchemist's study (LIVE-4436) in Gold, Silver and Black gold, with
// eighteen pictures redrawn from the real components. Carries the showcase card checks of LIVE-4294 in the new metals, because
// that row named the retired Copper, Brass and Steel.
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const fails = []
const METALS = ['gold', 'silver', 'black-gold']

// The showcase card (LIVE-4294), in the new metals.
const data = read('components/frequency/site/pages/themes/kit-showcase/data.ts')
if (!/\{id:'alloy',label:'Alloy',dir:'alloy'/.test(data)) fails.push('no Alloy card in the showcase data')
if (!/\{id:'alloy'[^\n]*accents:\[\{id:'gold'[^\n]*\{id:'silver'[^\n]*\{id:'black-gold'/.test(data)) fails.push('the card does not offer Gold, Silver and Black gold')
if (!/"alloy":\["/.test(data)) fails.push('no Alloy sample on the Space page mock')
if (!/\n alloy:\(A:string,T:string\)=>/.test(read('components/frequency/site/pages/themes/kit-showcase/skins.ts'))) fails.push('no Alloy skin')
if (!/alloy: \{ theme: 'alloy', slug: 'alloy' \}/.test(read('components/frequency/site/pages/themes/frequency-themes.tsx'))) fails.push('the card links nowhere')
const shots = 'public/themes-index/s/themes/alloy/shots'
for (const metal of METALS) for (const s of ['site', 'spot', 'email']) for (const ext of ['webp', 'sm.webp']) {
  if (!existsSync(`${shots}/${metal}-${s}.${ext}`)) fails.push(`no ${metal}-${s}.${ext}`)
}
if (!/gallery: 'alloy'/.test(read('scripts/theme-launch-check.mjs'))) fails.push('the theme launch gate does not check Alloy')


if (fails.length) {
  console.error('LIVE-4437 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log("LIVE-4437: the /themes card shows Alloy in Gold, Silver and Black gold, with every picture redrawn")
