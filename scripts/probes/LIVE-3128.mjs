// LIVE-3128: the Marketplace has an Events area and an event listing page that sells tickets with the
// EXISTING ticket checkout (Daniel 2026-12-07), and a view there never stamps discovery (no finder's
// fee from these pages). Static read, no render (probe CPU ceiling).
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const failures = []
const index = read('app/(main)/(marketplace)/market/events/page.tsx')
const listing = read('app/(main)/(marketplace)/market/events/[slug]/page.tsx')
const areas = read('components/frequency/members/marketplace/areas.tsx')
const card = read('components/frequency/members/marketplace/market-card.ts')
const entry = read('lib/commerce/marketplace-entry.ts')

if (!/listTicketedEventProjections/.test(index) || !/FqEventsBody/.test(index)) failures.push('no Events area index over the ticketed projections')
if (!/<TicketButton/.test(listing) || !/from '@\/app\/\(main\)\/events\/\[slug\]\/ticket-button'/.test(listing)) failures.push('the event listing does not mount the existing ticket checkout')
if (!/FqListingPage/.test(listing)) failures.push('the event listing does not use the Marketplace listing template')
if (!/EVENTS_DOOR_HREF = '\/market\/events'/.test(areas)) failures.push('the Events door does not lead to the Marketplace Events area')
if (!/\/market\/events\//.test(card)) failures.push('event cards do not open the Marketplace event page')
const reserved = /RESERVED_MARKET[^\n]*=[^\n]*new Set\(\[([^\]]*)\]/.exec(entry)
if (!reserved || !/'events'/.test(reserved[1])) failures.push('/market/events is not reserved from the discovery stamp (would add a finder\'s fee)')

if (failures.length) {
  console.error('LIVE-3128: ' + failures.join('; '))
  process.exit(1)
}
console.log('ok: Marketplace Events area sells through the existing ticket checkout, no discovery stamp')
