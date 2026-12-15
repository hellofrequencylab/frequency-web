#!/usr/bin/env node
// LIVE-3862 (owner 2026-12-14: "Make them show as named meeting times"). Pins the consequence: Google Calendar
// time is mirrored onto a linked Space under the event's own title ("Busy" only when untitled or marked private
// in Google), a block mirrored as "Busy" earlier is replaced once its event has a title, and on the Space calendar
// a booking, a team meeting or a titled block reads as a meeting, not as quiet busy time.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const plan = read('lib/calendar-sync/plan.ts')
const store = read('lib/calendar-sync/store.ts')
const google = read('lib/calendar-sync/google.ts')
const kinds = read('lib/calendar/planner/kinds.ts')
const chip = read('components/calendar-suite/suite-chip.tsx')
const agenda = read('components/calendar-suite/suite-agenda.tsx')
const bad = []

if (!/title: blockTitle\(r\)/.test(plan)) bad.push('the pull still mirrors Google events without their titles')
if (!/if \(r\.private\) return BUSY_TITLE/.test(plan) || !/visibility === 'private' \|\| value\.visibility === 'confidential'/.test(google)) bad.push('an event marked private in Google would bring its title over')
if (!/\$\{b\.title\}`/.test(plan)) bad.push('a block mirrored as "Busy" is never replaced once its event has a title')
if (/title: 'Busy',\n\s*all_day: b\.allDay/.test(store) || !/title: b\.title,/.test(store)) bad.push('mirrored blocks are still written as "Busy"')
if (!/export function isNamedMeeting/.test(kinds)) bad.push('no rule says which Busy-kind items are named meetings')
if (!/isNamedMeeting\(model\.kind, model\.title\)/.test(chip)) bad.push('a booking or named Google meeting still reads as quiet busy time on the month')
if (!/meeting \? 'Meeting' : look\.word/.test(agenda)) bad.push('the Agenda still labels a booking "Busy"')

if (bad.length) {
  console.error(`LIVE-3862 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3862 ok: Google time comes back under its own title and bookings read as meetings')
