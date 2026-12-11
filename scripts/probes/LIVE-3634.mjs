#!/usr/bin/env node
// LIVE-3634 (owner 2026-12-11 22:18Z: "Fix the 3 theme issues", one being the Cyber Witch samples on /themes reading "Table Nine").
// Consequence: the /themes gallery's Cyber Witch kit shows a Cyber Witch business ("Ash & Ember"), not the gathering sample Table Nine.
// scripts/render/theme-pages-shots.render.tsx names each theme's sample (SAMPLE), and the pictures were rendered again from it.
// The probe fails while the harness still names Cyber Witch "Table Nine" or any picture is still a retired Table Nine one (sha256 prefixes).
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'

const RETIRED = new Set('a07de08f69fc23b0 be1858b24620491e d05ecea1af0c9ab6 c87985028ec58ec2 f007e2405980c2a2 8c94277b29645c4b 14b7c8fc27cf26f2 c868b535261d734d 6477bd3ed7ea8d32 93ee16d531e10849'.split(' '))
const bad = []
const harness = readFileSync('scripts/render/theme-pages-shots.render.tsx', 'utf8')
if (!new RegExp("cyberwitch: \\{ name: 'Ash & Ember'").test(harness)) bad.push('the render harness does not name the Cyber Witch sample "Ash & Ember"')
for (const a of 'hex absinthe ice blood venom'.split(' ')) for (const s of 'site spot'.split(' ')) {
  const f = `public/themes-index/s/themes/cyberwitch/shots/${a}-${s}.webp`
  if (!existsSync(f) || !existsSync(f.replace('.webp', '.sm.webp'))) { bad.push(`missing ${f} or its phone copy`); continue }
  if (RETIRED.has(createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, 16))) bad.push(`${f} still reads Table Nine`)
}
if (bad.length) {
  console.error(`LIVE-3634 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3634 ok: the /themes Cyber Witch kit shows "Ash & Ember" in every accent')
