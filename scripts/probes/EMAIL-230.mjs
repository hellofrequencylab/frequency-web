// EMAIL-230: an open card in the Email app draws bare (no box, no shadow) and the phone keeps its canvas, as the
// handoff draws them, even though the app sits inside the member room whose near-white card shadow wins otherwise.
import { readFileSync } from 'node:fs'
const css = readFileSync('app/themes/frequency/email-pages.css', 'utf8')
const bad = []
if (!css.includes('[data-design="frequency"] [data-kit="email"] .card.open{box-shadow:none!important}')) bad.push('open cards still draw the member room box')
if (!css.includes('[data-design="frequency"] [data-kit="email"] .ph:not(.gr){background-color:var(--fq-bg-canvas)!important}')) bad.push('the phone takes the member photo tint')
if (bad.length) {
  console.error('EMAIL-230: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-230: open cards draw bare and the phone keeps its canvas in the Email app')
