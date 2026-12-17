#!/usr/bin/env node
// LIVE-4349: a Celestial site's block pages wear the design's masthead and footer: a flat bar under a gilt double rule, the name
// centred in the display face between the links, spaced capital links, the call as an underlined link, and a centred footer.
import { readFileSync } from 'node:fs'

const fail = []
const css = readFileSync('components/sites/celestial-css.ts', 'utf8')
if (!/\$\{SIGNATURE\}\$\{FRAME_DESIGN\}`/.test(css)) fail.push('the masthead layer is not in the Celestial sheet')
if (!/grid-template-areas:"nav logo cta"/.test(css)) fail.push('the name is not centred between the links')
if (!/border-bottom:3px double/.test(css)) fail.push('no gilt double rule under the masthead')
if (!/\.hs-footer-top\{grid-template-columns:1fr !important;justify-items:center/.test(css)) fail.push('the footer is not centred')
if (fail.length) {
  console.error(`LIVE-4349 FAIL:\n  ${fail.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-4349 ok: Celestial block pages wear the design masthead and footer')
