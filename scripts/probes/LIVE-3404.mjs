#!/usr/bin/env node
// LIVE-3404 (owner 2026-12-10: "Find 10 ways to improve readability and usability in the calendar. This looks gross.").
// Pins the consequence on the shared Space calendar month: an Event chip is one block of time then title with no
// repeated "EVENT" caption, a to-do is a check ring and not a second kind of card, four chips show before the
// overflow and a lone "+1 more" never hides one chip, weekends and today read at a glance, project bars step back
// after their first row, and the rail's "No date yet" list folds with a count.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const chip = read('components/calendar-suite/suite-chip.tsx')
const month = read('components/calendar-suite/suite-month.tsx')
const rail = read('components/calendar-suite/suite-rail.tsx')
const css = read('app/themes/frequency/admin-pages.css')

if (!/model\.kind === 'event'/.test(chip)) bad.push('an Event chip still prints its kind word on every chip')
if (!/cal-chip-time/.test(chip)) bad.push('the time does not lead the title on one line')
if (/model\.time,\s*\.\.\.model\.flags/.test(chip)) bad.push('the time still sits in the caption under the title')
if (!/cal-chip-check/.test(chip)) bad.push('a to-do has no check ring')
if (!/const DAY_CHIPS = 4\b/.test(month)) bad.push('a day still shows only three chips')
if (!/chips\.length === DAY_CHIPS \+ 1/.test(month)) bad.push('"+1 more" still hides a single chip')
if (!/data-weekend/.test(month)) bad.push('weekends are not marked')
if (!/INBOX_FOLD/.test(rail) || !/Show all \$\{inbox\.length\}/.test(rail)) bad.push('the No date yet list does not fold')
for (const [re, why] of [
  [/\.cal-day\[data-weekend\]/, 'no weekend step in the calendar sheet'],
  [/\.cal-day\[data-today\] \{ box-shadow: inset 0 0 0 1\.5px var\(--cal-select\)/, 'today is not a ringed cell'],
  [/\.cal-pbar:not\(\[data-starts\]\) \.cal-pbar-t \{ color: var\(--fq-text-muted\)/, 'a project bar shouts its title on every week'],
  [/\.cal-rail-title \.cal-needs \{ display: grid/, 'the rail Waiting on you line still strands its dot'],
  [/\.cal-chip\[data-overdue\] \.cal-chip-check/, 'an overdue to-do does not turn its ring red'],
]) if (!re.test(css)) bad.push(why)

if (bad.length) {
  console.error(`LIVE-3404 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3404 ok: the Space calendar month reads as time and title, with to-dos, projects and the rail stepped back')
