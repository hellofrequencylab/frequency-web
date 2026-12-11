#!/usr/bin/env node
// LIVE-3562 (owner 2026-12-11: "Make sure they are EXACT. There are many that are not representative of the theme layouts.").
// Consequence: the /themes gallery's New World kit offers New World's own five presets (lib/theme/new-world.ts NEW_WORLD_ACCENTS:
// Tide, Signal, Bloom, Ember, Fern) and shows each as the real New World site, Spotlight and email rendered from the theme's code
// (scripts/render/new-world-theme-shots.render.tsx, NW_ACCENT). Before, it offered Violet, Magenta and Sun (not New World presets;
// owner 2026-11-03: no violet) and showed a design-file site ("SAY WHAT HAPPENS HERE", caps, a flat nav) no New World site wears.
import { existsSync, readFileSync } from 'node:fs'

const data = readFileSync('components/frequency/site/pages/themes/kit-showcase/data.ts', 'utf8')
const theme = readFileSync('lib/theme/new-world.ts', 'utf8')
const nw = data.slice(data.indexOf(" {id:'new-world',"), data.indexOf(" {id:'network',"))
const acc = nw.slice(nw.indexOf('accents:['))
const shown = [...acc.slice(0, acc.indexOf(']')).matchAll(/\{id:'([a-z]+)',label:'([A-Za-z]+)',hex:'(#[0-9A-F]{6})'/g)].map((m) => ({ id: m[1], label: m[2], hex: m[3] }))
const presets = [...theme.slice(theme.indexOf('export const NEW_WORLD_ACCENTS'), theme.indexOf('} as const')).matchAll(/\n  ([a-z]+): \{\n    label: "([A-Za-z]+)",\n    accent: "(#[0-9A-F]{6})"/g)].map((m) => ({ id: m[1], label: m[2], hex: m[3] }))
const bad = []
if (presets.length < 5) bad.push(`read ${presets.length} New World presets, expected 5`)
if (JSON.stringify(shown) !== JSON.stringify(presets)) bad.push(`gallery accents ${JSON.stringify(shown)} are not New World's presets ${JSON.stringify(presets)}`)
if (/set:'new-world-/.test(nw)) bad.push('New World still points at the design-file accent pictures (s/accent/new-world-*)')
for (const { id } of shown) for (const s of ['site', 'spot', 'email']) for (const f of [`${id}-${s}.webp`, `${id}-${s}.sm.webp`]) {
  if (!existsSync(`public/themes-index/s/themes/new-world/shots/${f}`)) bad.push(`missing picture ${f}`)
}
if (bad.length) {
  console.error(`LIVE-3562 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3562 ok: the /themes New World kit shows its five real presets, rendered from the theme')
