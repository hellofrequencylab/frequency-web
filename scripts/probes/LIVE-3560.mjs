#!/usr/bin/env node
// LIVE-3560 (owner 2026-12-11: "Make sure they are EXACT. There are many that are not representative of the theme layouts.").
// Consequence: the /themes gallery's Bold kit shows the real Bold website, Spotlight and email in every accent it offers, rendered
// from the theme's own code (scripts/render/theme-pages-shots.render.tsx), instead of a drawn mock whose layout ("Run a tough room",
// orange first) no Bold site wears. Cyan, the teal a new Bold Space starts in, comes first.
import { existsSync, readFileSync } from 'node:fs'

const data = readFileSync('components/frequency/site/pages/themes/kit-showcase/data.ts', 'utf8')
const bold = data.slice(data.indexOf(" {id:'bold',"), data.indexOf(" {id:'temple',"))
const bad = []
if (!/^ \{id:'bold',label:'Bold',dir:'bold'/.test(bold)) bad.push('Bold has no rendered pictures (no dir), so the gallery draws its mock')
if (/biz:\{/.test(bold)) bad.push('Bold still carries the drawn mock copy (biz)')
const acc = bold.slice(bold.indexOf('accents:['))
const ids = [...acc.slice(0, acc.indexOf(']')).matchAll(/\{id:'([a-z]+)',label:/g)].map((m) => m[1])
if (ids[0] !== 'cyan') bad.push(`Bold starts on ${ids[0] ?? 'no accent'}, not the teal (cyan) a new Bold Space wears`)
for (const id of ids) for (const s of ['site', 'spot', 'email']) for (const f of [`${id}-${s}.webp`, `${id}-${s}.sm.webp`]) {
  if (!existsSync(`public/themes-index/s/themes/bold/shots/${f}`)) bad.push(`missing picture ${f}`)
}
if (ids.length !== 5) bad.push(`Bold offers ${ids.length} accents with pictures, not 5`)
if (bad.length) {
  console.error(`LIVE-3560 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3560 ok: the /themes Bold kit shows real Bold renders in all five accents')
