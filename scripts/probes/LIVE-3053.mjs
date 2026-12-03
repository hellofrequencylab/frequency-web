// LIVE-3053: a founder outreach note the drip runner sends moves the person's open Deal forward to Contacted
// (owner 2026-12-03: the 15 organizers who got the listed-event note still sat at Lead on Deals).
import { readFileSync } from 'node:fs'
const src = readFileSync('lib/spaces/drip-runner.ts', 'utf8')
if (!/if \(founderLane\) \{[\s\S]{0,200}creatorDealTouched\(row\.contact_id, 'contacted'\)/.test(src)) {
  console.error('the drip runner sends founder notes without moving the Deal to Contacted')
  process.exit(1)
}
console.log('ok: a sent founder note moves the Deal to Contacted')
