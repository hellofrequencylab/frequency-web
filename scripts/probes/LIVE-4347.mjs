#!/usr/bin/env node
// LIVE-4347: the public Celestial kit carries the design's signature, not plain blocks: the home hero is the centred invitation with its
// picture in an arch, night bands carry a starfield, steps are numbered I-IV, the seasons hang as prints, and side pictures stand in arches.
import { readFileSync } from 'node:fs'

const fail = []
const css = readFileSync('components/sites/celestial-css.ts', 'utf8')
const kit = readFileSync('lib/sites/kits/celestial-site.ts', 'utf8')
if (!/const hero = role\('RoleHero', \{\n    variant: 'center',/.test(kit)) fail.push('the home hero is not the centred invitation')
if (!/\$\{CONTRACT\}\$\{FRAME\}\$\{SIGNATURE\}/.test(css)) fail.push('the signature layer is not in the Celestial sheet')
for (const [re, what] of [
  [/counter\(cel-step,upper-roman\)/, 'Roman numerals on the steps'],
  [/section\[data-tone="band"\]\{background-image:\$\{STARS\}/, 'a starfield on the night bands'],
  [/data-variant="center"\] \[data-part="media"\]\{[^`]*border-radius:250px 250px/, 'the arch on the centred hero'],
  [/data-variant="mosaic"\]\[data-variant\] li\[data-part="item"\]\{[^`]*rotate\(-2deg\)/, 'the seasons as prints'],
  [/:has\(> :nth-child\(4\):last-child\)/, 'four cards as one row'],
]) if (!re.test(css)) fail.push(`missing ${what}`)
if (fail.length) {
  console.error(`LIVE-4347 FAIL:\n  ${fail.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-4347 ok: the Celestial kit wears the design signature (arch, stars, numerals, prints)')
