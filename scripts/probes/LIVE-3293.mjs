// LIVE-3293: a themed Space Spotlight never opens an empty page. Jack Up the Vibe's Spotlight (2026-12-09 theme pass)
// drew the house kit's Book, What's happening, Read reviews and Find your people doors with no services, events, reviews or
// Circles behind them, and Copper Armory's Link cards offered Book with no services and a ring whose Market page 404s.
import { readFileSync, existsSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const kit = read('lib/spotlight/space-kit-page.ts')
const page = read('components/spotlight/space-spotlight.tsx')
const themed = read('components/spotlight/themed-space-spotlight.tsx')
const cards = read('lib/entity-blocks/block-data-sources.ts')
const failures = []
if (!/facts\.has\?\.\[page as keyof SpotlightPresence\] === false\) return null/.test(kit)) failures.push('a kit door to an empty Space page is still drawn')
if (!/noBook && SPACE_PAGE\[content\.cta\.href\] === 'book'/.test(kit)) failures.push('the kit Book call still opens an empty Book page when the Space takes no bookings')
if (!/getSpaceSectionPresence\(space\.id, space\.slug\)/.test(page) || !/presence=\{presence\}/.test(page)) failures.push('the Spotlight page does not read which Space pages have something')
if (!/has: presence/.test(themed)) failures.push('the themed Spotlight does not pass what the Space has to the kit')
if (!/siteTakesBookings\(\{ serviceCount: b\.services\.length, windowCount: b\.windowCount \}\)/.test(cards)) failures.push('the Book link card still shows with no services or open times')
if (!/!\(p\.marketPublished \|\| shopOpen\)\) continue/.test(cards)) failures.push('a product link card still shows when its Market page 404s')
if (failures.length) {
  console.error(failures.map((f) => `✗ ${f}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-3293: a themed Space Spotlight only opens pages that have something on them')
