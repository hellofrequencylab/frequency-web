#!/usr/bin/env node
// LIVE-3561 (owner 2026-12-11: "Make sure they are EXACT. There are many that are not representative of the theme layouts.").
// Consequence: the /themes gallery's Wildheart kit shows the real Wildheart website, Spotlight and email in every accent it offers, rendered
// from the theme's own code (scripts/render/theme-pages-shots.render.tsx), instead of a drawn mock whose layout ("Slow work,
// in season.", photo right, a styled welcome email) no Wildheart site wears. Violet, the accent a new Wildheart Space starts in, comes first.
import { existsSync, readFileSync } from 'node:fs'

const data = readFileSync('components/frequency/site/pages/themes/kit-showcase/data.ts', 'utf8')
const wildheart = data.slice(data.indexOf(" {id:'wildheart',"), data.indexOf(" {id:'nocturne',"))
const bad = []
if (!/^ \{id:'wildheart',label:'Wildheart',dir:'wildheart'/.test(wildheart)) bad.push('Wildheart has no rendered pictures (no dir), so the gallery draws its mock')
if (/biz:\{/.test(wildheart)) bad.push('Wildheart still carries the drawn mock copy (biz)')
const acc = wildheart.slice(wildheart.indexOf('accents:['))
const ids = [...acc.slice(0, acc.indexOf(']')).matchAll(/\{id:'([a-z]+)',label:/g)].map((m) => m[1])
if (ids[0] !== 'violet') bad.push(`Wildheart starts on ${ids[0] ?? 'no accent'}, not the violet a new Wildheart Space wears`)
for (const id of ids) for (const s of ['site', 'spot', 'email']) for (const f of [`${id}-${s}.webp`, `${id}-${s}.sm.webp`]) {
  if (!existsSync(`public/themes-index/s/themes/wildheart/shots/${f}`)) bad.push(`missing picture ${f}`)
}
if (ids.length !== 5) bad.push(`Wildheart offers ${ids.length} accents with pictures, not 5`)
if (bad.length) {
  console.error(`LIVE-3561 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3561 ok: the /themes Wildheart kit shows real Wildheart renders in all five accents')
