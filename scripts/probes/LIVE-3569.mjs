#!/usr/bin/env node
// LIVE-3569 (owner 2026-12-11: "comb through every preview on /themes ... Make sure they are EXACT.").
// Consequence: the device collage at the top of /themes shows New World's real Spotlight and email (rendered from the theme, in its
// real Bloom and Ember presets), not the design file's "Magenta" and "Sun" pictures, which are not New World accents at all.
// The probe fails while the collage points at a design-file accent picture, or at a picture that is not in public/.
import { existsSync, readFileSync } from 'node:fs'

const src = readFileSync('components/frequency/site/pages/themes/kit-showcase/use-kit-showcase.ts', 'utf8')
const hd = src.split('const HD: Any[] = [')[1]?.split('\n  ]')[0] ?? ''
const bad = []
if (!hd) bad.push('no hero collage list (HD) found')
if (/s\/accent\/|'Magenta'|'Sun'/.test(hd) || /new-world-(magenta|sun)/.test(src)) bad.push('the collage still shows the design-file New World pictures (Magenta, Sun)')
for (const [, f] of hd.matchAll(/NW \+ '([^']+)'/g)) {
  if (!existsSync(`public/themes-index/s/themes/new-world/shots/${f}`)) bad.push(`missing picture ${f}`)
}
if (bad.length) {
  console.error(`LIVE-3569 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3569 ok: the /themes collage shows real New World renders')
