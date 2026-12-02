// SCAN-1473: Google Calendar sync runs on its own every hour for every connected Space, behind a switch.
// Fails while the sync runs only when someone presses Sync now.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []

const crons = JSON.parse(read('vercel.json') || '{}').crons ?? []
const cron = crons.find((c) => c.path === '/api/cron/calendar-sync')
if (!cron) bad.push('vercel.json schedules no /api/cron/calendar-sync')
else if (!/^\d{1,2} \* \* \* \*$/.test(cron.schedule)) bad.push(`the calendar-sync cron is not hourly (${cron.schedule})`)

const route = read('app/api/cron/calendar-sync/route.ts')
if (!route) bad.push('there is no calendar-sync cron route')
else {
  if (!/rejectUnauthorizedCron\(req\)/.test(route)) bad.push('the cron route does not check CRON_SECRET')
  if (!/runScheduledCalendarSync\(/.test(route)) bad.push('the cron route does not run the scheduled sync')
}

const engine = read('lib/cron/calendar-sync.ts')
if (!/envFlag\('CALENDAR_SYNC_CRON_ENABLED'\)/.test(engine)) bad.push('the background sync is not behind CALENDAR_SYNC_CRON_ENABLED')
if (!/calendarSyncReady\('google'\)/.test(engine)) bad.push('the background sync runs even while calendar sync itself is off')
if (!/listConnectedSyncConnections\(/.test(engine)) bad.push('the background sync does not list the connected Spaces')
if (!/runCalendarSync\([^)]*\{\}, \{ db \}\)/.test(engine)) bad.push('the background sync does not run the one sync, with no answers, through its own client')
if (!/\.eq\('state', 'connected'\)/.test(read('lib/calendar-sync/store.ts'))) bad.push('the connection list is not limited to connected calendars')
if (!/^CALENDAR_SYNC_CRON_ENABLED=$/m.test(read('.env.example'))) bad.push('.env.example does not list CALENDAR_SYNC_CRON_ENABLED blank')
if (!/CALENDAR_SYNC_CRON_ENABLED/.test(read('docs/RUNBOOKS.md'))) bad.push('docs/RUNBOOKS.md has no gate for CALENDAR_SYNC_CRON_ENABLED')

if (bad.length) {
  console.error('SCAN-1473: ' + bad.join('; '))
  process.exit(1)
}
console.log('SCAN-1473: Google Calendar sync runs every hour for connected Spaces, behind CALENDAR_SYNC_CRON_ENABLED')
