// LIVE-3872 (owner 2026-12-14, "make sure they have all the events listed"). Pins the consequence: the Shear Gatherings page
// lists every gathering the studio holds without a fixed date, each with a way to ask for the next one.
import { existsSync, readFileSync } from 'node:fs'
const kit = existsSync('lib/sites/kits/shear-site.ts') ? readFileSync('lib/sites/kits/shear-site.ts', 'utf8') : ''
const bad = []
for (const name of ['New Moon Sound Bath', 'Charity Sound Bath', 'Thursday meditation', 'Coffee and Conscious Conversation', 'Women’s circles', 'Couples workshops', 'Reiki certification']) {
  if (!kit.includes(`'${name}'`)) bad.push(`missing: ${name}`)
}
if (!kit.includes("label: 'Ask for the next date'")) bad.push('rows do not ask for the next date')
if (!kit.includes('bands([gatherIntro, calendar, yearRound,')) bad.push('the list is not on the Gatherings page')
if (bad.length) {
  console.error('LIVE-3872 failing:\n  ' + bad.join('\n  '))
  process.exit(1)
}
console.log('LIVE-3872 ok: every Shear gathering is listed with a way to ask for the next date')
