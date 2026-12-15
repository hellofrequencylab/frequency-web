// LIVE-3876 (owner 2026-12-14, "Create a Shear Karma share card"). Pins the consequence: a Shear-themed website's share-card route
// draws the Shear card, and every file that card reads is committed where its literal path points.
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const route = read('app/hosted/[host]/opengraph-image/route.tsx')
const bad = []
if (!route.includes("website?.theme === 'Shear'") || !route.includes('<ShearSiteCard')) bad.push('the share-card route does not draw the Shear card')
for (const f of ['lib/og/shear-site-card.tsx', 'lib/og/load-shear-card-assets.ts', 'public/fonts/Playfair-Light.woff', 'public/fonts/Playfair-LightItalic.woff', 'public/fonts/MonaSans-Medium.woff', 'public/sites/shear/og/portrait.jpg', 'public/sites/shear/logo/shear-karma-mark-ink.png']) {
  if (!existsSync(f)) bad.push(`missing: ${f}`)
}
if (bad.length) {
  console.error('LIVE-3876 failing:\n  ' + bad.join('\n  '))
  process.exit(1)
}
console.log('LIVE-3876 ok: the Shear website shares its own designed card')
