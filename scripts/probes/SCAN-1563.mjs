// SCAN-1563 probe: the Event JSON-LD names a person host (organizer + performer), fills CA/US only
// for a known California town, and splits the free-text venue line instead of publishing it whole
// as streetAddress. Reads source files; exits 1 when any half is missing.
import { readFileSync, existsSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const jsonld = read('lib/jsonld.ts')
const line = read('lib/events/venue-line.ts')
const host = read('lib/events/host-person.ts')
const data = read('app/discover/events/_data.ts')

const checks = {
  'performer from the host Person': /performer:\s*hostPerson/.test(jsonld),
  'Person organizer fallback': /\?\s*\{\s*organizer:\s*hostPerson\s*\}/.test(jsonld),
  'organizer url only when the organizer page is listed': host.includes('public_organizer_events') && jsonld.includes('/discover/events/organizer/'),
  'region/country filled from FOUNDING_CITIES only': /knownCaTown/.test(jsonld) && jsonld.includes('FOUNDING_CITIES.some('),
  'free-text line split, not published whole as streetAddress': jsonld.includes('parseVenueLine(freeLine)') && !/venue\?\.street \?\? freeLine/.test(jsonld) && line.includes('export function parseVenueLine'),
  'public page resolves the host person': data.includes('getEventHostPerson('),
}
const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k)
if (failed.length) {
  console.error(`SCAN-1563 open: ${failed.join('; ')}`)
  process.exit(1)
}
console.log('SCAN-1563 ok')
