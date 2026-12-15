#!/usr/bin/env node
// LIVE-3892 (owner 2026-12-15, overhaul plan step "dates that fill themselves"): 2 of 342 live projects
// carried a due day, so project bars and any Timeline were empty. Pins the consequence: a project nobody
// dated draws the run of its own dates and to-dos on the Month and the Week, never as Overdue, never for
// a deal, and never over a day the owner set.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bars = read('lib/calendar/project-bars.ts')
const bad = []

if (!/export function derivedProjectRun\(/.test(bars)) bad.push("a project's run is not read off its dates and to-dos")
if (!/export function derivedSpan\(/.test(bars) || !/overdue: false, done: false, derived: true/.test(bars)) bad.push('a derived run can read as Overdue')
if (!/projectDay\(p\.startOn\) \|\| projectDay\(p\.dueOn\) \|\| p\.targetKind === 'client'\) return null/.test(bars)) bad.push('a derived run can override a day the owner set, or draws a bar for every deal')
if (!/from !== to \? \{ from, to \} : null/.test(bars)) bad.push('a one-day project draws a bar over its own chip')
for (const f of ['components/calendar-suite/suite-month.tsx', 'components/calendar-suite/suite-week.tsx']) {
  if (!/calendarProjectSpans\(data\.plans, ctx\.today, data\)/.test(read(f))) bad.push(`${f} does not hand the calendar the project's own days`)
}
if (!/data-derived=\{bar\.derived \|\| undefined\}/.test(read('components/calendar-suite/suite-project-bar.tsx'))) bad.push('a derived bar is not marked, so it reads like a promised one')
if (!/\.cal-pbar\[data-derived\]/.test(read('app/themes/frequency/admin-pages.css'))) bad.push('a derived bar looks the same as a promised one')

if (bad.length) {
  console.error(`LIVE-3892 FAIL\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-3892 ok')
