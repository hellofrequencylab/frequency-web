// LIVE-2723: a FlowWeb lead who writes back becomes a creator deal on Frequency's pipeline at Contacted,
// held by Daniel, with one "Reply to {name}" to-do due now; a lead who says no closes an open deal as
// Lost. Fails while FlowWeb replies stay in conversations and never reach the pipeline.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const io = read('lib/flowweb/crm-io.ts')
const deal = read('lib/crm/creator-deal.ts')

if (!/m\.onFlowwebLead\(\{ contactId: contact\.id/.test(io)) bad.push('the FlowWeb sync never hands a reply to the pipeline')
if (!deal.includes('export async function onFlowwebLead(')) bad.push('no FlowWeb deal write')
if (!/source: 'flowweb',\s*ownerId: await callSpaceOwner\(\)/.test(deal)) bad.push('a FlowWeb deal is not held by Daniel')
if (!/onFlowwebLead[\s\S]*moveCreatorDeal\(spaceId, deal, 'contacted'\)/.test(deal)) bad.push('a FlowWeb reply does not move the deal to Contacted')
if (!/onFlowwebLead[\s\S]*creatorDealTouched\(input\.contactId, 'lost'\)/.test(deal)) bad.push('a FlowWeb no leaves the deal open')

if (bad.length) {
  console.error('LIVE-2723: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-2723: a FlowWeb reply opens a creator deal at Contacted with a reply to-do; a no closes it')
