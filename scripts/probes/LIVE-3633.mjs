#!/usr/bin/env node
// LIVE-3633 (owner 2026-12-11 22:18Z: "Fix the 3 theme issues", one being the Services samples on /themes reading "Table Nine").
// Consequence: the /themes gallery's Services kit shows a Services business ("Harbor Home"), not the gathering sample Table Nine.
// scripts/render/theme-pages-shots.render.tsx names each theme's sample (SAMPLE), and the pictures were rendered again from it.
// The probe fails while the harness still names Services "Table Nine" or any picture is still a retired Table Nine one (sha256 prefixes).
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'

const RETIRED = new Set('1850bdf17d6172f2 ddd580dedce81530 9212675041f828fe 57904a8afa16098c 28c7cc82a2392a67 d6b6d4d7ea4d4c68 7ca34f39b262f097 5dee5fdbaafa28ca a8dc20a71d57b5af aa5d6f34304bb863 9122a269c7f6c5b0 512b111f678ff035'.split(' '))
const bad = []
const harness = readFileSync('scripts/render/theme-pages-shots.render.tsx', 'utf8')
if (!new RegExp("services: \\{ name: 'Harbor Home'").test(harness)) bad.push('the render harness does not name the Services sample "Harbor Home"')
for (const a of 'tide signal bloom ember fern iris'.split(' ')) for (const s of 'site email'.split(' ')) {
  const f = `public/themes-index/s/themes/services/shots/${a}-${s}.webp`
  if (!existsSync(f) || !existsSync(f.replace('.webp', '.sm.webp'))) { bad.push(`missing ${f} or its phone copy`); continue }
  if (RETIRED.has(createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, 16))) bad.push(`${f} still reads Table Nine`)
}
if (bad.length) {
  console.error(`LIVE-3633 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3633 ok: the /themes Services kit shows "Harbor Home" in every accent')
