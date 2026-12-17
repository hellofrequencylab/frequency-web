// LIVE-4491: Alloy's store pictures show the forge (LIVE-4490): every metal's website, Spotlight and email, one dark set on the theme
// page, and a render fixture that draws the forge and not the study.
import { existsSync, readFileSync, readdirSync } from 'node:fs'

const fails = []
const need = (ok, words) => { if (!ok) fails.push(words) }
const shots = 'public/themes-index/s/themes/alloy/shots'
for (const m of ['gold', 'silver', 'black-gold', 'rose-gold']) for (const s of ['site', 'spot', 'email']) for (const ext of ['webp', 'sm.webp']) need(existsSync(`${shots}/${m}-${s}.${ext}`), `no ${m}-${s}.${ext}`)
need(readdirSync('public/brand/theme-pages/alloy').join() === 'email.jpg,site.jpg,spacedesk.jpg,spot.jpg', 'the theme page pictures are not the one dark set')
need(existsSync('public/brand/theme-share/alloy.jpg'), 'no share card')
const fixture = readFileSync('scripts/render/alloy-showcase.render.tsx', 'utf8') + readFileSync('scripts/render/alloy-space.render.tsx', 'utf8')
need(!/athanor|alchemist/i.test(fixture), 'the pictures are still drawn from the study')

if (fails.length) {
  console.error('LIVE-4491 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4491: Alloy store pictures are the forge, in all four metals')
