#!/usr/bin/env node
// LIVE-4042: the Projects page reads its rows in one round, not one after the other (owner 2026-12-16:
// "The projects pages are loading super slow"). Exits 1 while the reads still queue.
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const code = (p) =>
  (existsSync(new URL(p, root)) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const f = []
const suite = code('lib/calendar/team-suite.ts')
const body = suite.slice(suite.indexOf('export async function loadTeamCalendarSuite'))
// Every `await` in the loader is one more round trip the page waits for in a row.
const waits = (body.match(/\bawait\b/g) ?? []).length
if (waits > 2) f.push(`the calendar loader waits ${waits} times in a row (2 rounds at most)`)
const round = body.match(/await Promise\.all\(\[([\s\S]*?)\n  \]\)/)?.[1] ?? ''
for (const read of ['loadAdminCalendar(', 'listSpacePlans(', 'listTasksWithShared(', 'getSpaceTeam('])
  if (!round.includes(read)) f.push(`${read.slice(0, -1)} is not in the loader's first round of reads`)

const page = code('app/(main)/spaces/[slug]/settings/plans/page.tsx')
const pageRound = page.match(/const \[loaded, crm, waiting, paceLine\] = await Promise\.all\(\[([\s\S]*?)\n  \]\)/)?.[1] ?? ''
for (const read of ['loadTeamCalendarSuite(', 'readCrm(', 'listTriagePlans('])
  if (!pageRound.includes(read)) f.push(`${read.slice(0, -1)} waits for the other reads on the Projects page`)
if (!/Promise\.all\(\[\s*getDeals\(/.test(page)) f.push('the CRM rows are read one after the other')

if (f.length) {
  console.error('LIVE-4042 FAIL\n' + f.map((x) => ' - ' + x).join('\n'))
  process.exit(1)
}
console.log('LIVE-4042 ok')
