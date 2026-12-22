// SCAN-1657: links inside course and Discover prose (.dd-prose) are told apart from the words around
// them by colour alone (axe link-in-text-block, WCAG 1.4.1), found by the 2026-12-22 production pass.
// The fix lives in the core Frequency theme CSS, so it waits on the owner. Fails until a .dd-prose
// link rule draws an underline (or another non-colour cue).
import { readFileSync } from 'node:fs'
const css = readFileSync('app/themes/frequency/site-discover.css', 'utf8')
const rule = css.match(/\.dd-prose a[^{]*\{[^}]*\}/)
if (!rule || !/text-decoration(-line)?\s*:\s*underline/.test(rule[0])) {
  console.error('site-discover.css: no .dd-prose a rule with an underline; prose links still differ by colour only')
  process.exit(1)
}
console.log('SCAN-1657 ok: prose links carry an underline')
