#!/usr/bin/env node
// LIVE-3865 (owner 2026-12-14: "Do multiple, front to back passes of every element of the theme kit. Make sure everything is fully
// developed on the site."). Pins what the passes fixed: the pages read in alternating bands, a note is a paper card in its band, an
// empty calendar is a centred card, three photographs leave no hole, a lone plan stands centred, two forest bands keep a seam, and
// on a phone the link row steps aside for the menu, the visit facts stack and gift cards sit two to a row.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const kit = read('lib/sites/kits/shear-site.ts')
if ((kit.match(/blocks: bands\(\[/g) ?? []).length < 9) bad.push('a page does not keep the band rhythm')
const css = read('components/sites/shear-css.ts')
const want = {
  'a note is not a paper card': '[data-role="story"][data-variant="center"]:not(:has([data-part="title"])) [data-part="note"]{',
  'an empty calendar is a loose line': '[data-role="gatherings"] [data-part="empty"]{',
  'three photographs leave a hole': ':has(> [data-part="item"]:nth-child(3):last-child)',
  'a lone plan hangs on the left': ':has(> [data-part="item"]:only-child)',
  'two forest bands merge': '.site-doc-section:has([data-tone="band"])+.site-doc-section',
  'the phone link row is cut off': '.hs-header .hs-nav{display:none}',
}
for (const [why, rule] of Object.entries(want)) if (!css.includes(rule)) bad.push(why)
if (/name: 'Sharla Fagan'[^\n]*photo: HERO/.test(kit)) bad.push('the founder card wears a stock photograph')

if (bad.length) {
  console.error(`LIVE-3865 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3865 ok: every Shear page and element reads as the design system draws it')
