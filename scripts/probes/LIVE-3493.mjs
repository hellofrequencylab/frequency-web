#!/usr/bin/env node
// LIVE-3493 (owner 2026-12-10, on the live celestialtable.com: "this is NOT the website we designed"). Pins the consequence:
// the export's night band sections (the wheel of the year, the feast hero, the closing call) wear their band. The CSS port
// prefixed export tokens inside class names too (`.r--band` became `.r--cel-band`), so every band rule missed its section and
// light text sat on parchment. The prefix now touches custom property names only.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const kit = read('components/sites/celestial-table-kit-css.ts')
if (/[\w]--cel-/.test(kit)) bad.push('a class name in the kit sheet still carries a --cel- token prefix')
if (!kit.includes('.r.r--band{')) bad.push('the kit sheet has no .r.r--band rule')
const pages = read('components/sites/celestial-table-pages.ts')
if (!pages.includes('r r--band')) bad.push('the pages carry no band section')
if (!/'next-date': nf\.event \? nf\.date : nf\.date\.toLowerCase\(\)/.test(read('components/sites/celestial-table-public.tsx'))) bad.push('an undated feast reads "Date to come" mid-sentence')
if (!pages.includes('ct-btn ct-btn--secondary\\" href=\\"ct:notes')) bad.push('the moon-notes door is not a button on the band')

if (bad.length) {
  console.error(`LIVE-3493 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3493 ok: the Celestial Table band sections wear their band')
