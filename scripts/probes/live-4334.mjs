#!/usr/bin/env node
// LIVE-4334 (owner 2026-12-16: "duplicate themes with the full kit, available in the theme store"). Consequence: the /themes
// gallery shows a Craftsman kit section with its own website, Spotlight and email pictures for each of its five accents, rendered
// from the real theme code, and a See the full kit link to /themes/craftsman. Before, Craftsman was public with its own theme page,
// but the gallery listed twelve kits and no Craftsman.
import { existsSync, readFileSync } from 'node:fs'

const data = readFileSync('components/frequency/site/pages/themes/kit-showcase/data.ts', 'utf8')
const page = readFileSync('components/frequency/site/pages/themes/frequency-themes.tsx', 'utf8')
const skins = readFileSync('components/frequency/site/pages/themes/kit-showcase/skins.ts', 'utf8')
const bad = []
if (!/\{id:'craftsman',label:'Craftsman',dir:'craftsman'/.test(data)) bad.push('THEMES has no Craftsman kit')
if (!/"craftsman":\[/.test(data)) bad.push('SPD has no Craftsman Space sample')
if (!/Grenze\+Gotisch/.test(data)) bad.push('KIT_FONT_SHEET does not load Grenze Gotisch')
if (!/craftsman: \{ theme: 'craftsman', slug: 'craftsman' \}/.test(page)) bad.push('KIT_THEMES does not link Craftsman to its page and builder')
if ((skins.match(/\n craftsman:\(A:string/g) ?? []).length !== 2) bad.push('skins.ts lacks the Craftsman SKIN or DECO')
for (const a of ['walnut', 'saddle', 'forest', 'moss', 'oxblood']) for (const s of ['site', 'spot', 'email']) for (const f of [`${a}-${s}.webp`, `${a}-${s}.sm.webp`]) {
  if (!existsSync(`public/themes-index/s/themes/craftsman/shots/${f}`)) bad.push(`missing picture ${f}`)
}
if (bad.length) {
  console.error(`LIVE-4334 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-4334 ok: the /themes gallery shows Craftsman with its own pictures in all five accents')
