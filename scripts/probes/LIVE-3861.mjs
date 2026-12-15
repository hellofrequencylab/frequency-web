#!/usr/bin/env node
// LIVE-3861 (owner 2026-12-14: "I'm not sure what's wrong with our calendar but google cal seems way cleaner").
// Pins the consequence on the Space calendar: a timed item on the month is one line (dot, time, title) with no card
// and no kind word under it, Busy is a quiet grey line instead of a hatched card, a cancelled date is not drawn on
// the month or the Agenda, the month band carries no season line, the sidebar's Show list has no column of counts,
// and the undated to-do list starts closed.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const chip = read('components/calendar-suite/suite-chip.tsx')
const month = read('components/calendar-suite/suite-month.tsx')
const agenda = read('components/calendar-suite/suite-agenda.tsx')
const rail = read('components/calendar-suite/suite-rail.tsx')
const css = read('app/themes/frequency/admin-pages.css')
const bad = []

if (!/className="cal-chip-dot"/.test(chip) || !/data-dot=\{dotted/.test(chip)) bad.push('a timed month item is still a card, not a dot and a line')
if (/look\.word/.test(chip)) bad.push('a month chip still prints its kind word (Busy, Pencil) under the title')
if (/cal-called/.test(month)) bad.push('the month still strikes a cancelled date through its day')
if (!/rows: day\.rows\.filter\(\(r\) => !r\.cancelled\)/.test(agenda)) bad.push('the Agenda still lists cancelled dates')
if (/<span className="cal-count">\{counts\[layer\.key\]\}<\/span>/.test(rail)) bad.push('the Show list still prints a count beside every layer')
if (!/\{inboxOpen \? \(/.test(rail)) bad.push('the No date yet list still opens on load')
for (const [re, why] of [
  [/\.cal-suite \.cal-chip\[data-dot\] \.cal-chip-t \{ display: block; white-space: nowrap;/, 'a month item does not hold to one line'],
  [/\.cal-suite \.cal-chip-dot\[data-hollow\]/, 'Busy and Pencil have no hollow dot'],
  [/\.cal-suite \.cal-season, \.cal-suite \.cal-mhead \.cal-mline \{ display: none; \}/, 'the month band still prints its season line'],
  [/\.cal-title\[data-jump-trigger\]\[aria-haspopup\] > h2:not\(\.h1\) \{ font: 600 var\(--fq-text-h4\)\/1\.2 var\(--fq-font-sans\)/, 'the calendar title is still the display face'],
]) if (!re.test(css)) bad.push(why)

if (bad.length) {
  console.error(`LIVE-3861 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3861 ok: the Space calendar month reads as one line per item, quiet Busy, no cancelled dates, a plain sidebar')
