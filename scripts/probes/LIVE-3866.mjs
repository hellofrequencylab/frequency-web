#!/usr/bin/env node
// LIVE-3866 (owner 2026-12-14: "Search every page of her website"). Pins the consequence: the Shear site's salon team and Collective
// cards wear each person's own portrait from the studio's own site, not a stock photograph and not an empty frame.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const kit = existsSync('lib/sites/kits/shear-site.ts') ? readFileSync('lib/sites/kits/shear-site.ts', 'utf8') : ''
for (const [name, key] of [['Sharla Fagan', 'sharla'], ['April Kisselburg', 'april'], ['Chrystal Higgins', 'chrystal'], ['Kacie Lee Sears', 'kacie'], ['Juliana Robey', 'juliana'], ['Michelle René', 'michelleRene'], ['Michelle Bulda', 'michelleBulda']]) {
  if (!new RegExp(`name: '${name}'[^\\n]*photo: PORTRAIT\\.${key}\\b`).test(kit)) bad.push(`${name} has no portrait of her own`)
}
if (!kit.includes('const WIX = (id: string) => `https://static.wixstatic.com/media/${id}')) bad.push('the portraits are not the studio’s own photographs')

if (bad.length) {
  console.error(`LIVE-3866 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3866 ok: the Shear team and Collective wear their own portraits')
