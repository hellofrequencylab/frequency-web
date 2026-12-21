#!/usr/bin/env node
// Collective appointment calendar resilience (SCAN-1646). Question: can one practitioner's
// unreadable diary (sync on, other Space archived, or a read error) blank the public calendar
// for every visitor, and is the anonymous day view throttled? Exit 1 (FAIL) while either gap stands.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8')
const server = read('lib/sites/collective-week-server.ts')
const action = read('lib/sites/collective-week-actions.ts')
const f = []
if (!/conflicts\([^\n]*\)\.catch\(\(\)\s*=>\s*null\)/.test(server)) {
  f.push('collective-week-server.ts: one practitioner\'s conflicts() failure still rejects the whole day view')
}
if (/!owned\.data\?\.length\s*\|\|/.test(server)) {
  f.push('collective-week-server.ts: a synced practitioner with no other active Space still throws')
}
if (!/rateLimitOk\('collective-day'/.test(action)) {
  f.push('collective-week-actions.ts: the anonymous day view has no per-visitor rate limit')
}
if (f.length) {
  console.log('FAIL SCAN-1646\n- ' + f.join('\n- '))
  process.exit(1)
}
console.log('PASS SCAN-1646: a bad diary hides one practitioner only, and the public day view is throttled')
