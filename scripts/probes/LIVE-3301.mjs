// LIVE-3301: Copper Armory's Spotlight draws each door once. With no Links saved, the main button and the first door were both
// Shop the Armory to the same address (2026-12-09 theme pass); the doors now open the ethos page and Contact.
import { readFileSync, existsSync } from 'node:fs'

const src = existsSync('lib/spotlight/copper-armory-space-page.ts') ? readFileSync('lib/spotlight/copper-armory-space-page.ts', 'utf8') : ''
const failures = []
if (/\{ title: 'Shop the Armory', meta: host\(siteUrl\), href: siteUrl/.test(src)) failures.push('a door still repeats the Shop the Armory main button')
if (!/\{ title: 'Our ethos', meta: 'The forge and the guarantee'/.test(src)) failures.push('the ethos door is missing')
if (failures.length) {
  console.error(failures.map((f) => `✗ ${f}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-3301: the Copper Armory Spotlight draws each door once')
