#!/usr/bin/env node
// BOOK-023: busy time from a connected calendar refreshes without anyone pressing Sync now.
// Today a sync runs only from the calendar settings (Sync now, or answering a conflict) and once right
// after connecting, so a meeting added in Google an hour ago does not block a booking until someone
// syncs. Passes once a scheduled job (a cron route or a queue handler) runs the calendar sync.
import fs from 'node:fs'
import path from 'node:path'

const hits = []
const walk = (dir) => {
  if (!fs.existsSync(dir)) return
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(file)
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\./.test(entry.name) && /runCalendarSync\(/.test(fs.readFileSync(file, 'utf8'))) hits.push(file)
  }
}
walk('app/api/cron')
walk('lib/queue')
walk('lib/cron')
if (hits.length === 0) {
  console.error('no scheduled job runs the calendar sync: busy time is only as fresh as the last Sync now')
  process.exit(1)
}
console.log(`BOOK-023 ok: the calendar sync runs on a schedule (${hits.join(', ')})`)
