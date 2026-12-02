// LIVE-2721: the Creator Concierge keeps the pipeline true. Vera's first note moves the creator's deal
// to Contacted and closes its reach-out to-do; a clear no closes the deal as Lost. (A booking already
// moves it to Call booked, LIVE-2690.) Fails while Vera's work leaves the deal where it was.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const concierge = read('lib/concierge/creator-concierge.ts')
const deal = read('lib/crm/creator-deal.ts')

if (!/if \(note === 'intro'\) await creatorDealTouched\(contactId, 'contacted'\)/.test(concierge)) bad.push("Vera's first note does not move the deal to Contacted")
if (!/status: 'stopped'[\s\S]{0,200}creatorDealTouched\(contactId, 'lost'\)/.test(concierge)) bad.push('a clear no does not close the deal as Lost')
if (!deal.includes('export async function creatorDealTouched(')) bad.push('no deal write for Vera')
if (!/creatorDealTouched[\s\S]*REACH_OUT_TODO_PREFIX/.test(deal)) bad.push("Vera's first note leaves the reach-out to-do open")

if (bad.length) {
  console.error('LIVE-2721: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-2721: Vera moves creator deals to Contacted on her first note and to Lost on a no')
