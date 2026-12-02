#!/usr/bin/env node
// THE SPACE CALENDAR'S ADMIN VIEW, FULLSCREEN AND CONSOLE (owner 2026-11-29: "1. Public / Admin View on
// space. Admin can view all events / hide them to see what it looks like to the public. 2. Fullscreen
// Popup (admin view on space page) - Display the same view as the fullscreen 3. Console Calendar view -
// Max viewing / edits"). ADR-1983.
//
// Passes while: an admin opens /spaces/<slug>/calendar on the team calendar suite read through the ONE
// loader the console uses; a Team view / Public view switch (the console's words, SCAN-1398; the owner
// first said Admin view) flips between it and the guest calendar IN
// PLACE (owner 2026-11-29: "should not change pages, just views on that page"); the tab and the console
// both wrap that suite in the same Fullscreen, which covers the whole window and has a way out; and the
// console keeps a door to every edit tool its old desk held (SCAN-1397 made the desk a line of doors).
//
// Usage: node scripts/probes/space-calendar-admin-view-2026-11-29.mjs LIVE-2570. Exit 0 pass, 1 fail.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const code = (p) => read(p).replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ')

const id = process.argv[2]
if (id !== 'LIVE-2570') {
  console.error(`unknown row ${id}; known: LIVE-2570`)
  process.exit(2)
}

const f = []
const tab = code('app/(main)/spaces/[slug]/(profile)/calendar/page.tsx')
const consolePage = code('app/(main)/spaces/[slug]/settings/calendar/page.tsx')
const loader = code('lib/calendar/team-suite.ts')
const full = code('components/calendar-suite/suite-fullscreen.tsx')
const audience = code('lib/calendar/audience.ts')

if (!/export async function loadTeamCalendarSuite\(/.test(loader) || !/loadAdminCalendar\(/.test(loader))
  f.push('there is no one team-calendar loader that reads every event, Pencil and private date')
const views = code('components/calendar-suite/space-calendar-views.tsx')
if (!/loadTeamCalendarSuite\(/.test(tab) || !/<SpaceCalendarViews\b[\s\S]*suite=\{\{\s*\.\.\.loaded\.suite,[\s\S]*publicView=\{publicCalendar\}/.test(tab))
  f.push('an admin does not get both the Team view (team calendar) and the Public view on the Space Calendar tab')
if (!/initial=\{asksForPublicCalendar\(query\) \? 'public' : 'team'\}/.test(tab))
  f.push('the tab does not open on the Team view (or on the Public view for ?as=public)')
if (!/label: 'Team view'/.test(views) || !/label: 'Public view'/.test(views) || !/<SegmentedControl\b/.test(views))
  f.push('there is no in-place Team view / Public view switch')
if (!/useState<SpaceCalendarView>/.test(views) || !/history\.replaceState/.test(views) || /router\.push|<Link\b|SegmentedLinks/.test(views))
  f.push('the Team / Public switch changes pages instead of views on the page')
if (!/<SuiteFullscreen\b[\s\S]*<CalendarSuite \{\.\.\.suite\} home="tab" \/>/.test(views))
  f.push('the Team view on the Space tab has no Fullscreen around the same calendar')
// Each home keeps both views on its own page (owner 2026-11-30: "Make sure console links stay in the
// console"): Public view is the page's own address with ?as=public, and the console's is the console.
if (!/label: 'Team view'/.test(audience) || /'Admin view'/.test(audience) || !/\?as=public/.test(audience) || !/settings\/calendar/.test(audience))
  f.push('the Team view / Public view links do not keep each view on its own page')
if (!/loadTeamCalendarSuite\(/.test(consolePage) || !/<SuiteFullscreen\b[\s\S]*<CalendarSuite \{\.\.\.loaded\.suite\} needs=\{needs\} \/>/.test(consolePage))
  f.push('the console does not draw the shared calendar inside the same Fullscreen')
// The desk under the console calendar became one line of doors (SCAN-1397, ADR-1994). To-dos moved to
// Today and Plans to the Projects place, so their doors left on the owner's ask (SCAN-1456, 2026-12-01);
// Shared with you and Manage events are still one press away from the calendar.
if (!/<CalendarDoors doors=\{doors\}/.test(consolePage) || !['shared', 'events'].every((k) => new RegExp(`key: '${k}'`).test(consolePage)))
  f.push('the console lost a door to its edit tools (Shared with you, Manage events)')
if (!/fixed inset-0/.test(full) || !/aria-modal/.test(full) || !/Escape/.test(full))
  f.push('Fullscreen does not cover the window as a dialog that Escape closes')
if (!/createPortal\(/.test(full) || !/document\.body/.test(full))
  f.push('Fullscreen is not lifted to <body>, so the site header and footer can show over it')
if (!/'Exit fullscreen'/.test(full)) f.push('Fullscreen has no visible way out')
if (/<EventCalendar\b|loadAdminCalendar\(/.test(full)) f.push('Fullscreen mounts or loads a second calendar instead of lifting the same one')

if (f.length) {
  console.error(`LIVE-2570 FAIL\n - ${f.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-2570 ok: admins flip Team view / Public view in place, and Fullscreen lifts the one team calendar with a way out')
