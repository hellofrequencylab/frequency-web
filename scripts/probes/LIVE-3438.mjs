#!/usr/bin/env node
// LIVE-3438. Consequence: a shared /themes/services or /themes/cyberwitch link previews with its own theme card (a real
// JPEG under public/brand/theme-share), like the other public theme pages, instead of the site's root card.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const cards = readFileSync('lib/themes/share-cards.ts', 'utf8')
for (const id of ['services', 'cyberwitch']) {
  if (!new RegExp(`card\\('${id}',`).test(cards)) bad.push(`${id} has no entry in THEME_SHARE_CARDS`)
  const f = `public/brand/theme-share/${id}.jpg`
  if (!existsSync(f) || !readFileSync(f).subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) bad.push(`${f} is missing or not a JPEG`)
  if (!new RegExp(`shareImage: themeShareImage\\('${id}'\\)`).test(readFileSync(`app/(marketing)/themes/${id}/page.tsx`, 'utf8'))) bad.push(`/themes/${id} sets no shareImage`)
}
if (bad.length) {
  console.error(`LIVE-3438 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3438 ok: Services and CyberWitch share with their own theme cards')
