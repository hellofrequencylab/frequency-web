// LIVE-2720: once a creator call is booked, the deal page asks whether it happened. Held moves the deal
// to Call held and leaves "Send {name} the Founding Year link" due now; No-show puts it back at
// Contacted and leaves "Rebook {name}" for 9 AM Pacific tomorrow. Fails while a held call leaves no
// next step.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const deal = read('lib/crm/creator-deal.ts')
const core = read('lib/crm/creator-deal-core.ts')
const actions = read('app/(main)/admin/crm/actions.ts')
const page = read('app/(main)/admin/crm/pipeline/[id]/deal-detail.tsx')

if (!deal.includes('export async function recordCreatorCallOutcome(')) bad.push('no call outcome write')
if (!/pickCreatorStage\(list, outcome === 'held' \? 'held' : 'contacted'\)/.test(deal)) bad.push('Held and No-show do not move the stage')
if (!/Send \$\{who\} the Founding Year link/.test(core) || !/Rebook \$\{who\}/.test(core)) bad.push('an outcome leaves no next to-do')
if (!core.includes('export function nextMorningPacific(')) bad.push('a no-show rebook is not set for the next morning')
if (!/export async function markCreatorCall\([\s\S]{0,120}requireCrm\(\)/.test(actions)) bad.push('the outcome action is not gated to Console staff')
if (!page.includes("actions.markCreatorCall!(deal.id, 'held', deal.stage_id)") || !page.includes("actions.markCreatorCall!(deal.id, 'no_show', deal.stage_id)")) bad.push('the deal page offers no Held / No-show')

if (bad.length) {
  console.error('LIVE-2720: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-2720: a booked creator call ends in Held or No-show, each with its next to-do')
