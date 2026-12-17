// LIVE-4372: Boutique's pictures exist before its release, rendered from the theme's own code (never placeholders): the /themes
// showcase shots for each accent family (Sage, Clay, Forest: site, Spotlight and email, with their phone copies) and its theme share
// card. Before, a theme could go public with "picture on the way" slots (Celestial, 2026-12-16).
import { existsSync, statSync } from 'node:fs'

const fails = []
const has = (f) => existsSync(f) && statSync(f).size > 2000
for (const accent of ['sage', 'clay', 'forest']) {
  for (const s of ['site', 'spot', 'email']) {
    for (const ext of ['webp', 'sm.webp']) {
      const f = `public/themes-index/s/themes/boutique/shots/${accent}-${s}.${ext}`
      if (!has(f)) fails.push(`missing ${f}`)
    }
  }
}
if (!has('public/brand/theme-share/boutique.jpg')) fails.push('the Boutique theme share card is missing')
for (const f of ['scripts/render/boutique-site.render.tsx', 'scripts/render/boutique-showcase.render.tsx', 'scripts/render/boutique-showcase-shots.mjs']) if (!existsSync(f)) fails.push(`missing ${f}`)
if (fails.length) {
  console.error('LIVE-4372 FAIL\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4372 ok: Boutique has rendered showcase shots for every accent and its share card')
