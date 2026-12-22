// LIVE-4645 (child of LIVE-EDITOR-SHELL): on a phone the open inspector and the open left rail are overlays over
// the canvas, and the kit paints them as 72% glass with no blur. By day the Site showed through: on a dark Site
// (Midnight, House of Fates) the headline sat behind the fields and the section toolbar behind the tabs. Found on
// the signed-in sign-off pass of 2026-12-22. Under 821px an open rail or inspector is the solid raised surface by
// day as well as by night.
// Run: node scripts/probes/builder/LIVE-4645.mjs
import fs from 'node:fs'

const sheet = fs.readFileSync('app/themes/frequency/editor-shell.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const bad = []
// Every phone block (@media (max-width:820px)), each to the brace that closes it.
const blocks = []
for (let at = sheet.indexOf('@media (max-width:820px){'); at >= 0; at = sheet.indexOf('@media (max-width:820px){', at + 1)) {
  let depth = 0
  for (let i = sheet.indexOf('{', at); i < sheet.length; i++) {
    if (sheet[i] === '{') depth++
    else if (sheet[i] === '}' && --depth === 0) { blocks.push(sheet.slice(sheet.indexOf('{', at) + 1, i)); break }
  }
}
if (!blocks.length) bad.push('the editor sheet has no phone block (@media (max-width:820px)): re-point this probe')
const solid = (sel) => blocks.some((block) => block.split('}').some((rule) => {
  const [selectors, body = ''] = rule.split('{')
  return /background:var\(--fq-surface-raised\)/.test(body) &&
    selectors.split(',').some((s) => !/\.dark/.test(s) && s.replace(/\s+/g, ' ').trim().endsWith(sel))
}))
if (blocks.length && !solid('.pe[data-rf="0"] .insp')) bad.push('by day an open inspector on a phone is still see-through glass (no solid --fq-surface-raised rule without .dark)')
if (blocks.length && !solid('.pe[data-lf="0"] .rail')) bad.push('by day an open left rail on a phone is still see-through glass (no solid --fq-surface-raised rule without .dark)')
if (bad.length) { for (const b of bad) console.error('✗ ' + b); process.exit(1) }
console.log('✓ LIVE-4645: an open rail or inspector on a phone is a solid surface by day and by night')
