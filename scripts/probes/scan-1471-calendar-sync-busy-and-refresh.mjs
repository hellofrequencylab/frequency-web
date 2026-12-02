// SCAN-1471: Google Calendar sync keeps busy time that began before today, and a passing Google or network
// failure while refreshing the token never tells the owner to connect again.
import { readFileSync } from 'node:fs'

const run = readFileSync('lib/calendar-sync/run.ts', 'utf8')
const store = readFileSync('lib/calendar-sync/store.ts', 'utf8')
const oauth = readFileSync('lib/calendar-sync/oauth.ts', 'utf8')
const bad = []
if (!/busyBlocks\(remote\.events, zone\)\.filter\(\(b\) => Date\.parse\(b\.endsAt\) > Date\.parse\(fromWall\)\)/.test(run)) bad.push('the pull drops busy time that started before today (filters by start, not end)')
if (!/if \(fromWall\) q = q\.gt\('ends_at', fromWall\)/.test(store)) bad.push('mirrored blocks that began before today are never re-read, so they are never removed')
if (!/response\.status >= 500 \|\| response\.status === 429 \? \{ kind: 'retry' \}/.test(oauth) || !/outcome\.kind === 'retry'/.test(run)) bad.push('a Google 5xx or timeout on token refresh still reads as a lost connection')
if (bad.length) {
  console.error('SCAN-1471: ' + bad.join('; '))
  process.exit(1)
}
console.log('SCAN-1471: busy time is judged by its end, and a passing refresh failure says try again')
