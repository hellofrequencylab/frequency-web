// SCAN-1472: a claim's "still ahead" check reads each repeat's start in the event's own zone. starts_at keeps
// Pacific wall clock as UTC parts, so comparing it raw with the real now was off by up to 8 hours.
import { readFileSync } from 'node:fs'

const pure = readFileSync('lib/events/series-claim.ts', 'utf8')
const drafts = readFileSync('lib/events/event-drafts.ts', 'utf8')
const bad = []
if (!/eventInstant\(candidate\.startsAt, candidate\.timeZone\)/.test(pure)) bad.push('isSameSeries compares raw starts_at parts with the real now')
if (!/organizer_name, starts_at, time_zone'/.test(drafts) || !/timeZone: \(r\.time_zone as string \| null\)/.test(drafts)) bad.push('the claim reader does not pass each repeat its time zone')
if (bad.length) {
  console.error('SCAN-1472: ' + bad.join('; '))
  process.exit(1)
}
console.log("SCAN-1472: a claim reads each repeat's start in its own zone")
