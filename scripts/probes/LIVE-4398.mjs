#!/usr/bin/env node
// LIVE-4398: Bold and Wildheart's Spotlight pictures (gallery card, every accent, and the /themes page) show the theme's own house-kit
// story layout in that accent, not a plain list of link cards; Wildheart's five accent shots are no longer one identical file.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const fail = (m) => {
  console.error(`LIVE-4398 FAIL: ${m}`)
  process.exit(1)
}
const hash = (f) => createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, 16)
const render = readFileSync('scripts/render/theme-pages-shots.render.tsx', 'utf8')
if (!render.includes("t.mega === 'bold' || t.mega === 'wildheart' ? { ...preset, layout: `${t.mega}-kit:story`")) fail('the render does not give Bold and Wildheart their house-kit story layout')
const OLD = new Set(['778e395a7883fc0a', '17ff8e1765411a8f', 'c8b20ffe3a318f64', '6b5663aedb7d7653', 'a4aa818bf3b695ee', '9ab4e47431bf288b', '250d6839b5dd4652', '0e0bd7c8b4431413'])
const ACCENTS = { bold: ['cyan', 'fall', 'spring', 'summer', 'winter'], wildheart: ['violet', 'madder', 'winter', 'spring', 'summer'] }
for (const [t, list] of Object.entries(ACCENTS)) {
  const seen = new Set()
  for (const a of list) {
    for (const f of [`public/themes-index/s/themes/${t}/shots/${a}-spot.webp`, `public/themes-index/s/themes/${t}/shots/${a}-spot.sm.webp`]) {
      const h = hash(f)
      if (OLD.has(h)) fail(`${f} is still the old plain-list shot`)
    }
    const h = hash(`public/themes-index/s/themes/${t}/shots/${a}-spot.webp`)
    if (seen.has(h)) fail(`${t} ${a} Spotlight shot is identical to another accent's`)
    seen.add(h)
  }
  if (OLD.has(hash(`public/brand/theme-pages/${t}/spot.jpg`))) fail(`/themes/${t} Spotlight picture is still the old plain-list shot`)
}
console.log('LIVE-4398 PASS: Bold and Wildheart Spotlight pictures show the story layout, one distinct shot per accent')
