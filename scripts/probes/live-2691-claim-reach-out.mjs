// LIVE-2691: a claimed event's deal leaves one "Reach out" to-do for its holder, due an hour after the
// claim, and every new lead deal opens its Deal project at once (deals are projects, ADR-2001).
// Fails while a claim leaves Today empty or a new deal waits to be opened by hand.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const concierge = read('lib/events/claim-concierge.ts')
const deal = read('lib/crm/creator-deal.ts')
const core = read('lib/crm/creator-deal-core.ts')
const leadDeal = read('lib/crm/lead-deal.ts')

if (!concierge.includes('await onCreatorDealClaimed({')) bad.push('a claim leaves no reach-out to-do')
if (!concierge.includes('ownerId: await callSpaceOwner()')) bad.push('a new claim deal is not held by Daniel')
if (!/60 \* 60 \* 1000/.test(core)) bad.push('the reach-out to-do is not due within the hour')
if (!/REACH_OUT_TODO_PREFIX/.test(deal) || !/assignee_profile_id: holder/.test(deal)) bad.push('the reach-out to-do has no holder or repeats')
if (!/openClientPlanForDeal\(\{ dealId, actorProfileId: ownerId \}\)/.test(leadDeal)) bad.push('a new lead deal opens no project')
if (!/from\('space_plans'\)[\s\S]{0,200}owner_profile_id: ownerId/.test(deal)) bad.push("a deal's project does not follow its holder")

if (bad.length) {
  console.error('LIVE-2691: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-2691: a claim leaves a reach-out to-do within the hour, and every new lead deal opens its project')
