// LIVE-3195: the Deals list on Projects shows each Deal's source, email, what they do, real pipeline stage
// and dates (added, last emailed, next send or booking), sorted by stage then next date, in place of the
// generic "Deal / Active / No date yet / 0/0" row.
import { readFileSync, existsSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const dir = 'app/(main)/spaces/[slug]/settings/plans'
const list = read(`${dir}/deals-list.tsx`)
const place = read(`${dir}/plans-place.tsx`)
const page = read(`${dir}/page.tsx`)
const core = read('lib/crm/deal-facts-core.ts')
const loader = read('lib/crm/pipeline.ts')
const failures = []
for (const col of ['Source', 'Stage', 'Added', 'Last emailed', 'Next date']) if (!list.includes(`>${col}<`)) failures.push(`the Deals table has no ${col} column`)
if (!/f\?\.email/.test(list)) failures.push('a Deal row does not show its email')
if (!/f\?\.about/.test(list)) failures.push('a Deal row does not say what they do')
if (!/cat\.key === 'clients' && deals\?\.facts/.test(place) || !/<DealsList/.test(place)) failures.push('the Deals category still renders the generic project table')
if (!/loadDealFacts\(space\.id/.test(page)) failures.push('the Projects page does not load the Deal facts')
if (!/from\('email_events'\)[\s\S]{0,80}eq\('event_type', 'sent'\)/.test(loader)) failures.push('last emailed does not read send truth from email_events')
if (!/space_drip_enrollments/.test(loader)) failures.push('the next scheduled send is not read from the drip enrollments')
if (!/space_bookings/.test(loader)) failures.push('bookings are not read for the next date')
if (!/export function compareDealFacts/.test(core) || !/hold/.test(core)) failures.push('the list has no stage-then-next-date order with On hold last')
if (!/export function dealTier/.test(core) || !/if \(a\.tier !== b\.tier\) return a\.tier - b\.tier/.test(core)) failures.push('priority Deals (replied or added by hand) do not sort above scraped ones')
if (!/comms_conversations/.test(loader) || !/last_inbound_at/.test(loader)) failures.push('a reply is not read from the inbound threads')
const card = read(`${dir}/deal-facts-panel.tsx`)
const drawer = read('app/(main)/spaces/[slug]/settings/calendar/plan-drawer.tsx')
if (!card || !/<DealFactsPanel facts=\{dealFacts\}/.test(drawer)) failures.push('the Deal drawer does not show the Deal facts')
if (failures.length) {
  console.error(failures.map((f) => `✗ ${f}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-3195: the Deals list shows source, email, what they do, stage and dates, sorted by stage then next date')
