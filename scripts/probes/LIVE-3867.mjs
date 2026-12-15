#!/usr/bin/env node
// LIVE-3867 (owner 2026-12-14, on the live Shear Karma site: "The header and hero are still fucked"). Pins the consequence: the Shear
// header is the design's NavBar (a full-width bar, the 64px wreath, small wide-tracked links, one Book pill; transparent over an
// opening photograph), and the full hero mirrors with "Photo side: Left" so the words never fall across a face on the right.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const css = existsSync('components/sites/shear-css.ts') ? readFileSync('components/sites/shear-css.ts', 'utf8') : ''
if (!/\$\{A\} \.hs-pill\{max-width:none;margin:0;min-height:88px;[^}]*border-radius:0/.test(css)) bad.push('the header is still the floating house pill')
if (!/\.hs-header \.shk-mark\{width:64px;height:64px\}/.test(css)) bad.push('the wreath is not the design’s 64px')
if (!/\.hs-nav-track\{[^}]*text-transform:uppercase/.test(css)) bad.push('the links are not the design’s wide-tracked caps')
// The bar lies over the opening photograph (LIVE-3873 made it fixed so it also stays with the reader) and is clear there.
if (!/:has\(main \.site-doc-section:nth-child\(1 of \.site-doc-section\) \[data-role="hero"\]\[data-variant="full"\]\) \.hs-header\{position:(absolute|fixed)/.test(css) || !css.includes('.hs-header:not([data-scrolled]):not([data-open]) .hs-pill{background:linear-gradient(')) bad.push('the bar is not transparent over the opening photograph')
if (!/\[data-role="hero"\]\[data-variant="full"\]\[data-flip\] \[data-part="copy"\]\{justify-self:start\}/.test(css)) bad.push('the hero cannot mirror for a subject on the right')

if (bad.length) {
  console.error(`LIVE-3867 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3867 ok: the Shear header is the design NavBar and the hero mirrors for its photograph')
