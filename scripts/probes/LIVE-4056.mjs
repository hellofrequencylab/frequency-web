#!/usr/bin/env node
// LIVE-4056: the team calendar's events, private layer and to-dos are read in one round each, not in a chain
// (owner 2026-12-16: "The projects pages are loading super slow"). Exits 1 while the reads still queue.
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const code = (p) =>
  (existsSync(new URL(p, root)) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const f = []
const cal = code('lib/calendar/admin-calendar.ts')
const body = cal.slice(cal.indexOf('export async function loadAdminCalendar'), cal.indexOf('export async function listProgramYearEventRows'))
const waits = (body.match(/\bawait\b/g) ?? []).length
if (waits > 2) f.push(`loadAdminCalendar waits ${waits} times in a row (2 at most)`)
const round = body.match(/await Promise\.all\(\[([\s\S]*?)\n  \]\)/)?.[1] ?? ''
for (const read of ['listOwnedEventRows(', 'listSpaceCalendarEvents(', 'listStaffCalendarItems(', 'listDueDateItems('])
  if (!round.includes(read)) f.push(`${read.slice(0, -1)} is not in the calendar's one round of reads`)
const tasks = code('lib/calendar/shared-tasks.ts')
if (!/const ownRead = listTasks\(\{ spaceId, limit: 500 \}\)[\s\S]{0,80}const sharedIds = await listSharedPlanIds\(spaceId\)\s+const own = await ownRead/.test(tasks)) f.push('the to-dos wait for the shared plan ids')
const page = code('app/(main)/spaces/[slug]/settings/calendar/page.tsx')
const pageRound = page.match(/const \[loaded, publicRead, coHostRequests\] = await Promise\.all\(\[([\s\S]*?)\n  \]\)/)?.[1] ?? ''
for (const read of ['loadTeamCalendarSuite(', 'loadPublicCalendar(', 'listIncomingShareRequestsForSpace('])
  if (!pageRound.includes(read)) f.push(`${read.slice(0, -1)} waits for the other reads on the Calendar page`)

if (f.length) {
  console.error('LIVE-4056 FAIL\n' + f.map((x) => ' - ' + x).join('\n'))
  process.exit(1)
}
console.log('LIVE-4056 ok')
