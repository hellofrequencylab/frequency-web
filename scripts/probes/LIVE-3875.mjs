// LIVE-3875 (owner 2026-12-14, "the mega menu is still fucked too"). Pins the consequence: the Shear mega panel is a full-width
// sheet under the bar with a display line, the doors as ruled rows, and (on Services) the arched photograph beside them.
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const css = read('components/sites/shear-css.ts')
const chrome = read('components/sites/shear-chrome.tsx')
const bad = []
if (!css.includes('.hs-mega-panel,${A} .hs-header .hs-mega-panel{max-width:none!important;margin:0;border:0;')) bad.push('the panel is not a full-width sheet')
if (!css.includes('${A} .hs-mega-lyric{grid-column:1;')) bad.push('no display line beside the doors')
if (!css.includes('${A} .hs-mega-links a{grid-column:2;display:grid;')) bad.push('the doors are not ruled rows')
if (!chrome.includes("lyric: 'Three ways in, under one roof.'")) bad.push('the Services panel has no line')
if (!css.includes('.hs-header:not([data-scrolled]):not([data-open]) .shk-mark{width:84px;height:84px}') || !css.includes('drop-shadow(0 4px 14px')) bad.push('the wreath is not drawn larger and clearer over the photograph')
if (bad.length) {
  console.error('LIVE-3875 failing:\n  ' + bad.join('\n  '))
  process.exit(1)
}
console.log('LIVE-3875 ok: the Shear mega menu is a full-width sheet with a line, ruled doors and the arched photograph')
