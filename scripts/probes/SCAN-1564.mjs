// SCAN-1564: /llms.txt names the live local listings (the next public events, Circles and Spaces) through
// the sitemap's own public readers, /llms-full.txt carries a lighter copy, the discover and events index
// titles name North County San Diego, and the public footer links the North County hub.
import { readFileSync, existsSync } from 'node:fs'

const fail = (m) => { console.error(`SCAN-1564 FAIL: ${m}`); process.exit(1) }
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')

const local = read('lib/seo/llms-local.ts')
if (!local) fail('lib/seo/llms-local.ts is missing')
for (const call of ['listSitemapEventEntries({ occurrences: indexedOccurrences', 'getPublicCircles(', 'listNetworkedSpaces()', 'resolveProfileSiteCanonical(']) {
  if (!local.includes(call)) fail(`the local listings do not read through ${call}`)
}
if (!/This week in \$\{FOUNDING_PLACE\}/.test(local)) fail('the section is not headed "This week in North County San Diego"')
if (!/localListingSection\(\{ events: 30/.test(read('app/llms.txt/route.ts'))) fail('/llms.txt does not print the local listings')
if (!read('app/llms-full.txt/route.ts').includes('localListingSection(')) fail('/llms-full.txt does not print the local listings')
if (!read('lib/events/series-seo.ts').includes('select(`id, slug, title, city,')) fail('the sitemap event reader does not carry title and city')
if (!read('app/discover/circles/page.tsx').includes("title: 'Community groups in North County San Diego'")) fail('/discover/circles title is not local')
if (!read('app/discover/events/page.tsx').includes("title: 'Things to do in North County San Diego this week'")) fail('/discover/events title is not local')
if (!read('app/(main)/events/index-data.ts').includes("title: 'Events in North County San Diego'")) fail('the /events fallback title is not local')
const nav = read('lib/frequency/site-nav.ts')
const footer = nav.slice(nav.indexOf('export const FOOTER_COLUMNS'), nav.indexOf('export const FOOTER_LEGAL'))
if (!footer.includes("href: '/north-county-san-diego'")) fail('the public footer does not link /north-county-san-diego')
console.log('SCAN-1564 ok')
