// SCAN-1612: every page of a Space and every funnel page names its OWN share card, not the general one.
// Crawl of 2026-12-10: 112 Space pages (Book, Calendar, Shop, Contact...) and 19 funnel pages (Post Your
// Event, the walkthrough, pricing...) previewed as the general Frequency card; /spaces/<slug>/events had none.
import { readFileSync, existsSync } from 'node:fs'
const rd = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const bad = []
const ROUTE = 'app/cards/opengraph-image/[...key]/route.tsx'
const route = rd(ROUTE)
if (!route) bad.push('no shared card route at ' + ROUTE)
if (!/kind === 'space'/.test(route) || !/spaceCardResponse\(/.test(route)) bad.push('the card route draws no Space page card')
if (!/kind === 'page'/.test(route) || !/PAGE_CARDS\[/.test(route)) bad.push('the card route draws no funnel page card')
const meta = rd('lib/spaces/profile-metadata.ts')
if (/ROOT_OG_IMAGES/.test(meta)) bad.push('a Space page still names the general card')
if (!/shareCardImages\(cardKey/.test(meta) || !/twitterCardImages\(cardKey\)/.test(meta)) bad.push('a Space page does not name its own card for OpenGraph and X')
if (!/spaceCardResponse\(slug\)/.test(rd('app/(public)/spaces/[slug]/opengraph-image.tsx'))) bad.push('the profile root and its pages draw two different Space cards')
if (!/pageCardKey\(seo\.path\)/.test(rd('lib/seo/frequency-pages.ts'))) bad.push('funnel pages do not name their own card')
const cards = rd('lib/og/page-cards.ts')
for (const [file, slug] of [
  ['app/walkthrough/page.tsx', 'walkthrough'],
  ['app/(marketing)/pricing/page.tsx', 'pricing'],
  ['app/(marketing)/about/page.tsx', 'about'],
  ['app/(marketing)/for/page.tsx', 'for'],
  ['app/(marketing)/mindless/page.tsx', 'mindless'],
  ['app/(marketing)/north-county-san-diego/page.tsx', 'north-county-san-diego'],
  ['app/(marketing)/launch-school/page.tsx', 'launch-school'],
]) {
  const s = rd(file)
  if (/ROOT_OG_IMAGES/.test(s) || !s.includes(`shareCardImages('page/${slug}')`) || !s.includes(`twitterCardImages('page/${slug}')`)) bad.push(`${file} does not name its own card`)
  if (!new RegExp(`['"]?${slug}['"]?: \\{`).test(cards)) bad.push(`no card drawn for page/${slug}`)
}
for (const slug of ['post-your-event', 'launch-your-business', 'free-spotlight', 'create-a-space', 'email-marketing', 'start-a-series', 'launch-your-website']) {
  if (!cards.includes(`'${slug}': {`)) bad.push(`no card drawn for /${slug}`)
}
if (!/export async function generateMetadata/.test(rd('app/(main)/spaces/[slug]/(profile)/events/page.tsx'))) bad.push('/spaces/<slug>/events answers with no share card')
if (bad.length) { console.error('SCAN-1612: ' + bad.join('; ')); process.exit(1) }
console.log('SCAN-1612: Space pages and funnel pages each name their own share card')
