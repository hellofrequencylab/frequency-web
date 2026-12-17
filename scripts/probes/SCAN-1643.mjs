// SCAN-1643. Consequence: /llms.txt names every public theme page (Craftsman, Co-Work, Celestial, Alloy, ...), each with
// its one-line promise, read from the pickers' own list so a released theme is cited the day it ships, and a theme
// bought outright (its page 404s, LIVE-4201) is left out. Before, the corpus said "a library of 15 themes" and linked none.
import { readFileSync } from 'node:fs'

const src = readFileSync('app/llms.txt/route.ts', 'utf8')
const bad = []
if (!/'## Website themes'/.test(src)) bad.push('no Website themes section')
if (!/SITE_THEMES\.filter\(\(t\) => !claimed\.has\(t\.id\)\)/.test(src)) bad.push('the section is not read from SITE_THEMES minus the claimed themes')
if (!/themePagePath\(t\.id\)/.test(src)) bad.push('the lines do not link each theme page')
if (!/await claimedThemeIds\(\)/.test(src)) bad.push('a theme bought outright is not dropped')
if (!/\.\.\.themes,\n\s*'## Live directories'/.test(src)) bad.push('the section is not printed')
if (bad.length) {
  console.error('SCAN-1643 FAIL\n  ' + bad.join('\n  '))
  process.exit(1)
}
console.log('SCAN-1643 ok: llms.txt names every public theme page')
