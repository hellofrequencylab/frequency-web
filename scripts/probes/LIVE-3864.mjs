#!/usr/bin/env node
// LIVE-3864 (owner 2026-12-14, on the live Shear Karma site: "This is way off"). Pins the consequence: a Shear website runs every
// section edge to edge (the house page column steps aside), the hero is the design's full-bleed photograph with the words on the
// right, and the forest footer carries the design's brand column (trademark line, address, certifications) and its three columns.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const css = read('components/sites/shear-css.ts')
if (!css.includes('${A} .mw-wrap.mw-other{max-width:none;padding:0}')) bad.push('sections sit in the house page column, boxed on the ground')
if (!/\[data-role="hero"\]\[data-variant="full"\] \[data-part="copy"\]\{justify-self:end/.test(css)) bad.push('the hero words are not in the right column')
if (!/\[data-role="hero"\]\[data-variant="full"\] \[data-part="media"\] img\{opacity:1\}/.test(css)) bad.push('the hero photograph is dimmed, not full strength')
const chrome = read('components/sites/shear-chrome.tsx')
for (const w of ['Certified California Green Business', 'Changing lives one hair at a time', 'Belong']) if (!chrome.includes(w)) bad.push(`the footer lacks the design's "${w}"`)
if (!/shk \? <ShearFooterBrand \/>/.test(read('components/sites/site-chrome.tsx'))) bad.push('the footer does not draw the Shear brand column')

if (bad.length) {
  console.error(`LIVE-3864 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3864 ok: the Shear site runs edge to edge with the design hero and footer')
