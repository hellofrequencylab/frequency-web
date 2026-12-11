#!/usr/bin/env node
// LIVE-3570 (owner 2026-12-11: "Fix the 3 theme issues"). Consequence: a Travel site, its Spotlight and its emails wear the accent
// the owner picked (Coral, Gold or any hex), where before the Travel skin re-pointed --color-primary at its own coral and the
// lagoon stayed fixed, so the pick did nothing. The /themes gallery shows Travel in its three accents.
// The probe fails while any of the four paths skips the owner's accent, or a gallery accent has no rendered picture.
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => readFileSync(f, 'utf8')
const bad = []
if (!existsSync('lib/theme/travel-accent.ts')) bad.push('no owner-accent bridge (lib/theme/travel-accent.ts)')
if (!/TRAVEL_OWNER_ACCENT_CSS\}/.test(read('components/sites/travel-css.ts'))) bad.push('the Travel site sheet does not load the bridge')
if (!/theme === 'Travel'\) Object\.assign\(tokens, travelOwnerAccentVars\(brandAccent\)/.test(read('lib/sites/editor/theme.ts'))) bad.push('websiteThemeVars does not hand a Travel site the owner accent')
if (!/TravelKitSpotlightLayout layout=\{layout as TravelKitLayoutId\} content=\{c\} accent=\{accent\}/.test(read('components/spotlight/themed-space-spotlight.tsx'))) bad.push('the Travel Spotlight is not given the owner accent')
if (!/travelOwnerAccentVars\(brand\.accent\)/.test(read('lib/theme/travel-kit-email.ts'))) bad.push('Travel emails ignore the owner accent')
const travel = read('components/frequency/site/pages/themes/kit-showcase/data.ts').match(/\{id:'travel',[^\n]*/)?.[0] ?? ''
for (const id of ['lagoon', 'coral', 'gold']) {
  if (!travel.includes(`id:'${id}'`)) bad.push(`the gallery does not offer Travel in ${id}`)
  for (const s of ['site', 'spot', 'email']) if (!existsSync(`public/themes-index/s/themes/travel/shots/${id}-${s}.webp`)) bad.push(`missing ${id}-${s}.webp`)
}
if (bad.length) {
  console.error(`LIVE-3570 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3570 ok: Travel sites, Spotlights and emails wear the owner accent; the gallery shows all three')
