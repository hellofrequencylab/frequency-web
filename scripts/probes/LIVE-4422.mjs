#!/usr/bin/env node
// LIVE-4422: Bold and Wildheart's email pictures (gallery card, every accent, and the /themes page) show the theme's own house-kit
// letter (cover photo, display face, accent button), not the plain platform email every Space gets.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const fail = (m) => {
  console.error(`LIVE-4422 FAIL: ${m}`)
  process.exit(1)
}
const hash = (f) => createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, 16)
const render = readFileSync('scripts/render/theme-pages-shots.render.tsx', 'utf8')
if (!/t\.mega === 'bold' \|\| t\.mega === 'wildheart'\) \{\s*const \{ houseKitWelcomeEmail \}/.test(render)) fail('the render does not write Bold and Wildheart emails with houseKitWelcomeEmail')
const OLD = new Set(['0f949b6a3397eedc', '310d928b062d745b', '851156f8b5bc5e0e', 'b79965118aade457'])
const ACCENTS = { bold: ['cyan', 'fall', 'spring', 'summer', 'winter'], wildheart: ['violet', 'madder', 'winter', 'spring', 'summer'] }
for (const [t, list] of Object.entries(ACCENTS)) {
  const seen = new Set()
  for (const a of list) {
    const f = `public/themes-index/s/themes/${t}/shots/${a}-email.webp`
    const h = hash(f)
    if (OLD.has(h) || OLD.has(hash(f.replace('.webp', '.sm.webp')))) fail(`${f} is still the plain platform email`)
    if (seen.has(h)) fail(`${t} ${a} email shot is identical to another accent's`)
    seen.add(h)
  }
  if (OLD.has(hash(`public/brand/theme-pages/${t}/email.jpg`))) fail(`/themes/${t} email picture is still the plain platform email`)
}
console.log('LIVE-4422 PASS: Bold and Wildheart email pictures show their own letter, one per accent')
