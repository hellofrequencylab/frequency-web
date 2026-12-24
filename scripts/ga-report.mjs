#!/usr/bin/env node
// GA4 report reader CLI (HYG-270): read GA4 through production's report route instead of a browser.
//
//   node scripts/ga-report.mjs ticket
//       Makes a ticket, keeps it in a private file, and prints the one SQL statement that turns it on
//       (run that against production; the statement holds only the ticket's hash). Good for 8 hours.
//   node scripts/ga-report.mjs channels 2026-12-06 2026-12-12
//   node scripts/ga-report.mjs channels,landing_pages,cities,key_events 7daysAgo yesterday --limit 25   (--bots keep: raw, bot screens in)
//   node scripts/ga-report.mjs --json '{"start":"2026-12-06","end":"2026-12-12","dimensions":["sessionSource","sessionMedium","city"],"metrics":["sessions","engagedSessions"]}'
//
// Named reports and the request shape: lib/analytics/ga-report.ts. Usage notes: docs/RUNBOOKS.md (GA4 report reader).
import { createHash, randomBytes } from 'node:crypto'
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const TICKET_FILE = process.env.GA_REPORT_TICKET_FILE || join(tmpdir(), 'frequency-ga-report-ticket')
// Fixed on purpose: the ticket is a credential, so it is only ever sent to production.
const ORIGIN = 'https://frequencylocal.com'
const args = process.argv.slice(2)

function fail(message) { console.error(message); process.exit(1) }

if (args[0] === 'ticket') {
  const ticket = randomBytes(32).toString('hex')
  writeFileSync(TICKET_FILE, ticket, { mode: 0o600 })
  chmodSync(TICKET_FILE, 0o600)
  const value = JSON.stringify({ sha256: createHash('sha256').update(ticket).digest('hex'), expiresAt: new Date(Date.now() + 8 * 3600_000).toISOString() })
  console.log('Ticket saved (not shown). Run this on production, then read reports for the next 8 hours:\n')
  console.log(`insert into public.platform_settings (key, value, updated_at) values ('ga_report_ticket_v1', '${value}', now())\non conflict (key) do update set value = excluded.value, updated_at = now();`)
  process.exit(0)
}

if (!args.length || args[0] === '--help') fail(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 12).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'))
if (!existsSync(TICKET_FILE)) fail('No ticket yet. Run: node scripts/ga-report.mjs ticket')

const flag = (name) => { const i = args.indexOf(name); return i === -1 ? null : args[i + 1] }
let body
if (flag('--json')) {
  try { body = JSON.parse(flag('--json')) } catch { fail('--json is not valid JSON') }
} else {
  const [names, start, end] = args
  if (!names || !start || !end) fail('Give: <report[,report]> <start> <end>')
  body = { start, end, reports: names.split(',').map((report) => ({ report })) }
  if (flag('--limit')) body.limit = Number(flag('--limit'))
  if (flag('--hosts')) body.hosts = flag('--hosts')
}
if (flag('--bots')) body.bots = flag('--bots')

const response = await fetch(`${ORIGIN}/api/analytics/report`, {
  method: 'POST',
  headers: { authorization: `Bearer ${readFileSync(TICKET_FILE, 'utf8').trim()}`, 'content-type': 'application/json' },
  body: JSON.stringify(body),
  signal: AbortSignal.timeout(60_000),
})
const text = await response.text()
let json
try { json = JSON.parse(text) } catch { fail(`HTTP ${response.status}: not JSON`) }
if (response.status === 401) fail('Ticket refused: it expired or its SQL was never run. Run: node scripts/ga-report.mjs ticket')
if (!response.ok) fail(`HTTP ${response.status}: ${json.error ?? 'failed'}${json.reports ? `\nReports: ${json.reports.join(', ')}` : ''}`)
if (args.includes('--raw')) { console.log(JSON.stringify(json, null, 2)); process.exit(0) }

for (const report of json.reports) {
  console.log(`\n# ${report.name}  ${report.start} to ${report.end}  (${report.hosts === 'site' ? json.hostname : 'all hosts'}, property ${json.propertyId})`)
  console.log([...report.dimensions, ...report.metrics].join('\t'))
  for (const row of report.rows) console.log(row.join('\t'))
  if (report.totals) console.log([...report.dimensions.map((_, i) => (i === 0 ? 'TOTAL' : '')), ...report.totals].join('\t'))
  for (const note of report.notes) console.log(`note: ${note}`)
}
