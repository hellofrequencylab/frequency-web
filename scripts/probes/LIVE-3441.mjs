#!/usr/bin/env node
// LIVE-3441 (owner 2026-12-10: "every theme kit has all of its parts"). Consequence: the /themes gallery shows a Travel kit section
// with its own website, Spotlight and email pictures, and a See the full kit link to /themes/travel. Before, Travel was public
// (LIVE-3245) with its own theme page, but the gallery listed eleven kits and no Travel.
import { existsSync, readFileSync } from 'node:fs'

const data = readFileSync('components/frequency/site/pages/themes/kit-showcase/data.ts', 'utf8')
const page = readFileSync('components/frequency/site/pages/themes/frequency-themes.tsx', 'utf8')
const skins = readFileSync('components/frequency/site/pages/themes/kit-showcase/skins.ts', 'utf8')
const bad = []
if (!/\{id:'travel',label:'Travel',dir:'travel'/.test(data)) bad.push('THEMES has no Travel kit')
if (!/"travel":\[/.test(data)) bad.push('SPD has no Travel Space sample')
if (!/travel: \{ theme: 'travel', slug: 'travel' \}/.test(page)) bad.push('KIT_THEMES does not link Travel to its page and builder')
if ((skins.match(/\n travel:\(A:string/g) ?? []).length !== 2) bad.push('skins.ts lacks the Travel SKIN or DECO')
for (const s of ['site', 'spot', 'email']) for (const f of [`lagoon-${s}.webp`, `lagoon-${s}.sm.webp`]) {
  if (!existsSync(`public/themes-index/s/themes/travel/shots/${f}`)) bad.push(`missing picture ${f}`)
}
if (bad.length) {
  console.error(`LIVE-3441 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3441 ok: the /themes gallery shows Travel with its own pictures')
