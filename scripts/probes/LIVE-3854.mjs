#!/usr/bin/env node
// LIVE-3854 (owner 2026-12-14: "make sure every element is fully programmed into the theme kit"). Pins the consequence: a Space on
// the private Shear theme offers the Shear Karma design system's own six Spotlight looks, the themed Spotlight draws them (not the
// network kit), each look keeps the door style the design pairs it with, and the next-up ticket reads the Space's real gatherings.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const layouts = read('lib/spotlight/layouts.ts')
if (!/shear: LAYOUT_BLURBS\.map\(\(\[n, label, blurb\]\) => \(\{ id: `shear-kit:/.test(layouts)) bad.push('the Shear theme offers no Spotlight looks of its own')
if (!/MORE_PRIVATE_LAYOUT_PREFIXES = \[[^\]]*'shear-kit:'/.test(layouts)) bad.push('shear-kit looks are not kept private to the theme')
if (!/shear: 'shear'/.test(layouts)) bad.push('the Shear theme does not key its stored look')
const themed = read('components/spotlight/themed-space-spotlight.tsx')
if (!/theme === 'shear'[\s\S]{0,700}ShearKitSpotlightLayout/.test(themed)) bad.push('the themed Spotlight does not draw the Shear looks')
const kit = read('components/spotlight/shear-kit-layouts.tsx')
for (const [look, door] of [['stack', 'button'], ['card-wall', 'card'], ['story', 'button'], ['calendar-first', 'text'], ['shop-front', 'button'], ['profile', 'text']]) {
  if (!new RegExp(`'?${look}'?: '${door}'`).test(kit)) bad.push(`${look} is not drawn with ${door} doors`)
}
if (/#[0-9a-fA-F]{3,6}\b/.test(kit.replace(/&#\d+;/g, ''))) bad.push('the Spotlight hardcodes a hex colour instead of the --shk- tokens')
if (!/theme === 'shear'[\s\S]{0,300}loadMensworkLive/.test(read('components/spotlight/space-spotlight.tsx'))) bad.push('the next-up ticket does not read the Space\'s live gatherings')
if (!/mayWearTheme\('shear', space\.slug\)/.test(read('lib/spotlight/shear-space-page.ts'))) bad.push('the doors open for a Space the theme is not released to')

if (bad.length) {
  console.error(`LIVE-3854 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log("LIVE-3854 ok: the Shear theme's Spotlight wears the design system's six looks")
