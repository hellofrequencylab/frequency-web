#!/usr/bin/env node
// THE SPACE CALENDAR'S ADMIN VIEW, FULLSCREEN AND CONSOLE (owner 2026-11-29: "1. Public / Admin View on
// space. Admin can view all events / hide them to see what it looks like to the public. 2. Fullscreen
// Popup (admin view on space page) - Display the same view as the fullscreen 3. Console Calendar view -
// Max viewing / edits"). ADR-1983.
//
// Passes while: an admin opens /spaces/<slug>/calendar on the team calendar suite read through the ONE
// loader the console uses; a Public view switch shows the guest calendar; the tab and the console both
// wrap that suite in the same Fullscreen; and the console keeps its full edit desk.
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
if (!/if \(adminAllowed && !asksForPublicCalendar\(query\)\) \{[\s\S]*loadTeamCalendarSuite\([\s\S]*<CalendarSuite \{\.\.\.loaded\.suite\} home="tab" \/>/.test(tab))
  f.push('an admin does not open the Space Calendar tab on the team calendar (Admin view)')
if (!/<SuiteFullscreen\b[\s\S]*<CalendarSuite \{\.\.\.loaded\.suite\} home="tab"/.test(tab))
  f.push('the Admin view on the Space tab has no Fullscreen around the same calendar')
if (!/<CalendarAudienceToggle slug=\{slug\} audience="public" home="tab" \/>/.test(tab))
  f.push('an admin on the public view has no switch back to the Admin view')
if (!/label: home === 'tab' \? 'Admin view' : 'Team view'/.test(audience) || !/calendar\?as=public/.test(audience))
  f.push('the switch does not read Admin view / Public view on the tab')
if (!/loadTeamCalendarSuite\(/.test(consolePage) || !/<SuiteFullscreen\b[\s\S]*<CalendarSuite \{\.\.\.loaded\.suite\} \/>/.test(consolePage))
  f.push('the console does not draw the shared calendar inside the same Fullscreen')
if (!/<CalendarDeskPanels\b/.test(consolePage)) f.push('the console lost its edit desk (To-dos, Plans, Shared, Manage events)')
if (!/fixed inset-0/.test(full) || !/aria-modal/.test(full) || !/Escape/.test(full))
  f.push('Fullscreen does not cover the window as a dialog that Escape closes')
if (/<EventCalendar\b|loadAdminCalendar\(/.test(full)) f.push('Fullscreen mounts or loads a second calendar instead of lifting the same one')

if (f.length) {
  console.error(`LIVE-2570 FAIL\n - ${f.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-2570 ok: admins get the Admin view, a Public view switch and Fullscreen on the one team calendar')
