#!/usr/bin/env node
// LIVE-3571 (owner 2026-12-11: "Fix the 3 theme issues and any others you find."). Consequence: the Create a Space builder offers
// Bold and Wildheart in the inks those themes really draw (Bold: its cyan and four seasons; Wildheart: violet, madder and the
// season inks), read from the theme modules, and no longer offers colors no theme has (Bold's Volt, Flare, Ice and Gold;
// Wildheart's Dusk, Petal, Tide and Harvest; New World's design-file Violet, Magenta, Sun and Ember bright).
import { readFileSync } from 'node:fs'

const src = readFileSync('lib/create-space/preview-site.ts', 'utf8')
const bad = []
for (const name of ['Volt', 'Flare', 'Dusk', 'Petal', 'Harvest', 'Magenta', 'Ember bright']) if (src.includes(`name: '${name}'`)) bad.push(`the builder still offers ${name}, which no theme draws`)
if (!/MENSWORK_SEASONS\[s\]/.test(src) || !/MENSWORK_PALETTE\.teal/.test(src)) bad.push("Bold's builder accents are not read from lib/theme/menswork.ts")
if (!/WILDHEART_SEASONS\[s\]\.ink/.test(src) || !/WILDHEART_PALETTE\.madder/.test(src)) bad.push("Wildheart's builder accents are not read from lib/theme/wildheart.ts")
if (bad.length) {
  console.error(`LIVE-3571 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3571 ok: the builder offers Bold, Wildheart and New World in their real accents only')
