// LIVE-4910: each upcoming trip on a Travel website has its own page. Fails while the site's /events/<slug> on a Travel site
// with the kit's trip page is not drawn as that trip page, the travel bag cannot be focused on the trip in the address, or a
// trip card does not open the site's own trip page.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const helper = read('lib/sites/travel-trip-page.ts')
if (!/export function travelTripFocus\(/.test(helper) || !/export function tripPageHref\(/.test(helper)) bad.push('no trip page routing helper')
const page = read('components/sites/site-page.tsx')
if (!/const tripFocus = [\s\S]{0,400}travelTripFocus\(/.test(page)) bad.push('the site page never routes a trip to the trip page')
if (!/const pageSlug = tripFocus \? TRAVEL_TRIP_PAGE : askedPage/.test(page)) bad.push('the trip event is not drawn as the trip page')
if (!/loadTravelLive\(space\.id, space\.slug, withSeries\.events, tripFocus\)/.test(page)) bad.push('the travel bag is not focused on the trip in the address')
if (!/focus\?: string \| null/.test(read('lib/sites/travel-live-from.ts')) || !/focus\?: string/.test(read('lib/sites/travel-live.ts'))) bad.push('the travel bag has no focus')
if (!/loadTravelLive = cache\(async \([^)]*focus\?: string \| null\)/.test(read('lib/sites/travel-live-load.ts'))) bad.push('the loader cannot read the focused trip tiers')
const parts = read('components/page-editor/blocks/travel-parts.tsx')
if (!/tripPageHref\(e\.slug/.test(parts)) bad.push('trip cards do not open the site trip page')
if (!/live\?\.focus/.test(parts)) bad.push('tripsOf does not lead with the focused trip')
if (bad.length) {
  console.error('LIVE-4910: ' + bad.join(' | '))
  process.exit(1)
}
console.log('LIVE-4910: a Travel site draws each upcoming trip on its own page')
