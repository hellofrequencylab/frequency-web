// SCAN-1615: the Space type hubs (/discover/spaces/business, /discover/spaces/nonprofit) name their own share
// card. Re-crawl of 2026-12-10 after SCAN-1613: /discover/spaces/business was one of the last pages left on
// the general Frequency card.
import { readFileSync } from 'node:fs'
const bad = []
const page = readFileSync('app/discover/spaces/[type]/page.tsx', 'utf8')
if (/ROOT_OG_IMAGES/.test(page) || !page.includes('shareCardImages(`page/discover-spaces-${type}`') || !page.includes('twitterCardImages(`page/discover-spaces-${type}`)')) bad.push('a Space type hub does not name its own card')
const cards = readFileSync('lib/og/page-cards.ts', 'utf8')
for (const t of ['business', 'nonprofit']) if (!cards.includes(`'discover-spaces-${t}': {`)) bad.push(`no card drawn for the ${t} hub`)
if (bad.length) { console.error('SCAN-1615: ' + bad.join('; ')); process.exit(1) }
console.log('SCAN-1615: each Space type hub names its own share card')
