// LIVE-2722: Frequency's own Projects page shows one pace line above its deals: this week's creator
// calls booked and held, and the Founding Year money since Dec 1 against the $20,000 December goal.
// Fails while the pace toward the goal is nowhere on the page the deals live on.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const core = read('lib/crm/deals-pace-core.ts')
const io = read('lib/crm/deals-pace.ts')
const page = read('app/(main)/spaces/[slug]/settings/plans/page.tsx')

if (!/DEALS_GOAL_CENTS = 20_000_00/.test(core)) bad.push('no $20,000 goal')
if (!/by Dec 31/.test(core)) bad.push('the line does not name the Dec 31 deadline')
if (!io.includes('CREATOR_CALL_SERVICE_ID') || !io.includes("from('founding_members')")) bad.push('the line does not count creator calls and Founding Years')
if (!/space\.type === 'root' \? dealsPaceLine\(await loadDealsPace\(/.test(page)) bad.push('the Projects page does not draw the line for Frequency')
if (!page.includes('{pace && <p')) bad.push('the line is computed but not shown')

if (bad.length) {
  console.error('LIVE-2722: ' + bad.join('; '))
  process.exit(1)
}
console.log("LIVE-2722: Frequency's Projects page shows the weekly call pace and the Founding Year money toward $20,000")
