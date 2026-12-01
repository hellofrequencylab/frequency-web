// LIVE-2634: a claim link hands the organizer the whole series, not one date. Found events are often weekly
// meetups posted as separate dates (The Group realign, 2026-12-01: 132 dates, 23 events). Passes when claimEvent
// carries the rest of the series through the pure isSameSeries rule. Fails on 2026-12-01 main.
import { readFileSync, existsSync } from 'node:fs'

const bad = []
const drafts = readFileSync('lib/events/event-drafts.ts', 'utf8')
const body = drafts.slice(drafts.indexOf('export async function claimEvent('))
if (!body.includes('claimSeriesSiblings(')) bad.push('claimEvent does not claim the rest of the series')
if (!existsSync('lib/events/series-claim.ts')) bad.push('lib/events/series-claim.ts is missing')
else if (!readFileSync('lib/events/series-claim.ts', 'utf8').includes('export function isSameSeries')) bad.push('isSameSeries is gone')
if (!existsSync('lib/events/series-claim.test.ts')) bad.push('the series-claim test is missing')
if (bad.length) {
  console.error('LIVE-2634: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-2634: a claim takes the whole series')
