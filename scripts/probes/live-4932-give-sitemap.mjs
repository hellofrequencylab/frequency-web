// LIVE-4932: a published site whose fund is open lists its /give page in sitemap.xml and llms.txt, the same rule that serves
// the page (readSiteGive). Fails when hostedSitePages cannot add Give, or when either crawler route never reads the fund.
import { readFileSync } from 'node:fs'

const bad = []
const crawl = readFileSync('lib/sites/hosted-crawl.ts', 'utf8')
if (!/takesGifts/.test(crawl) || !/slug: SITE_GIVE_SLUG, label: 'Give'/.test(crawl)) bad.push('hostedSitePages never adds the Give page')
for (const f of ['app/hosted/[host]/sitemap.xml/route.ts', 'app/hosted/[host]/site-llms/route.ts']) {
  if (!/readSiteGive\(space\.id\)/.test(readFileSync(f, 'utf8'))) bad.push(`${f} never reads the Space's fund`)
}
if (bad.length) { console.error('LIVE-4932: ' + bad.join(' | ')); process.exit(1) }
console.log('LIVE-4932 ok: the Give page is in the site sitemap and llms.txt while the fund is open')
