// LIVE-3877 (owner 2026-12-14, "Double check everything"). Pins the consequence: the Shear Karma kit, its menu and its Spotlight
// read in the studio's American spelling, and the first membership is the studio's real Color Touch-Up with its real perks.
import { existsSync, readFileSync } from 'node:fs'
const files = ['lib/sites/kits/shear-site.ts', 'components/sites/shear-chrome.tsx', 'components/spotlight/shear-kit-layouts.tsx']
const bad = []
for (const f of files) {
  const src = existsSync(f) ? readFileSync(f, 'utf8') : ''
  const hits = src.match(/['"`][^'"`\n]*\b(colour|Colour|grey|channelled)\b[^'"`\n]*['"`]/g)
  if (hits) bad.push(`${f}: ${hits.slice(0, 3).join(' | ')}`)
}
const kit = existsSync(files[0]) ? readFileSync(files[0], 'utf8') : ''
if (!kit.includes("name: 'Color Touch-Up'") || !kit.includes('10% off every other service')) bad.push('the first membership is not the studio\'s Color Touch-Up')
if (bad.length) {
  console.error('LIVE-3877 failing:\n  ' + bad.join('\n  '))
  process.exit(1)
}
console.log('LIVE-3877 ok: the Shear kit reads in the studio\'s own spelling and its Color Touch-Up is the real one')
