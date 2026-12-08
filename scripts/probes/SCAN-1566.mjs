// SCAN-1566: an unclaimed listing names its organizer on the page ("By <name> · Organizer not on Frequency
// yet") but its Event JSON-LD named none, so Google flagged "missing organizer" on 26 live events
// (second SEO pass 2026-12-08). The enrichment read must carry organizer_name and eventSchema must use it.
import { readFileSync } from 'node:fs'
const data = readFileSync('app/discover/events/_data.ts', 'utf8')
const ld = readFileSync('lib/jsonld.ts', 'utf8')
const read = /\.select\('[^']*\borganizer_name\b[^']*'\)/.test(data.slice(data.indexOf('export async function getEventEnrichment')))
const used = /event\.organizer_name\?\.trim\(\)/.test(ld.slice(ld.indexOf('export function eventSchema')))
if (!read || !used) {
  console.error(`SCAN-1566 FAIL: enrichment reads organizer_name=${read}, eventSchema names it=${used}`)
  process.exit(1)
}
console.log('SCAN-1566 ok: an unclaimed listing names its organizer in the Event JSON-LD')
