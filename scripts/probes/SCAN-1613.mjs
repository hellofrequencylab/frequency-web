// SCAN-1613: topics, /for doors, city x practice hubs, comparisons, courses, guides and the Discover
// indexes each name their OWN share card. Crawl of 2026-12-10: 14 topics, 9 /for doors, 9 city hubs and the
// Discover indexes previewed as the general card; /vs, /courses and 5 guides shipped a raw photo at the wrong size.
import { readFileSync, existsSync } from 'node:fs'
const rd = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const bad = []
const route = rd('app/cards/opengraph-image/[...key]/route.tsx')
for (const kind of ['topic', 'for', 'city', 'vs', 'course']) {
  if (!route.includes(`kind === '${kind}'`)) bad.push(`the card route draws no ${kind} card`)
}
for (const [file, key] of [
  ['app/discover/topics/[slug]/page.tsx', 'topic/${channel.slug}'],
  ['app/for/[niche]/page.tsx', 'for/${niche}'],
  ['app/(marketing)/vs/[slug]/page.tsx', 'vs/${slug}'],
  ['app/(marketing)/courses/[slug]/page.tsx', 'course/${slug}'],
  ['app/(marketing)/courses/[slug]/week-1/page.tsx', 'course/${slug}'],
]) {
  const s = rd(file)
  if (!s.includes(`shareCardImages(\`${key}\``) || !s.includes(`twitterCardImages(\`${key}\`)`)) bad.push(`${file} does not name its own card`)
}
const hub = rd('app/discover/events/in/[city]/[category]/page.tsx')
if (/ROOT_OG_IMAGES/.test(hub) || !/shareCardImages\(cardKey/.test(hub) || !/twitterCardImages\(cardKey\)/.test(hub)) bad.push('a city hub does not name its own card')
const cards = rd('lib/og/page-cards.ts')
for (const [file, slug] of [
  ['app/(marketing)/vs/page.tsx', 'vs'],
  ['app/(marketing)/courses/page.tsx', 'courses'],
  ['app/(marketing)/courses/business-of-community/page.tsx', 'courses-business-of-community'],
  ['app/(marketing)/loneliness/page.tsx', 'loneliness'],
  ['app/(marketing)/friendship-as-an-adult/page.tsx', 'friendship-as-an-adult'],
  ['app/(marketing)/how-to-build-community/page.tsx', 'how-to-build-community'],
  ['app/(marketing)/how-to-start-a-circle/page.tsx', 'how-to-start-a-circle'],
  ['app/(marketing)/how-to-be-more-social/page.tsx', 'how-to-be-more-social'],
  ['app/discover/page.tsx', 'discover'],
  ['app/discover/circles/page.tsx', 'discover-circles'],
  ['app/discover/events/page.tsx', 'discover-events'],
  ['app/discover/journeys/page.tsx', 'discover-journeys'],
  ['app/discover/topics/page.tsx', 'discover-topics'],
  ['app/discover/practices/page.tsx', 'discover-practices'],
  ['app/discover/spaces/page.tsx', 'discover-spaces'],
  ['app/discover/cities/page.tsx', 'discover-cities'],
]) {
  const s = rd(file)
  if (/ROOT_OG_IMAGES/.test(s) || !s.includes(`shareCardImages('page/${slug}')`) || !s.includes(`twitterCardImages('page/${slug}')`)) bad.push(`${file} does not name its own card`)
  if (!new RegExp(`['"]?${slug}['"]?: \\{`).test(cards)) bad.push(`no card drawn for page/${slug}`)
}
if (!/'?events'?: \{/.test(cards) || !/pageCardKey\(route\)/.test(rd('lib/page-content.ts'))) bad.push('/events does not name its own card')
if (bad.length) { console.error('SCAN-1613: ' + bad.join('; ')); process.exit(1) }
console.log('SCAN-1613: topics, doors, city hubs, comparisons, courses, guides and Discover indexes each name their own share card')
