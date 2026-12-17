// LIVE-4487 probe: the short event shelves (home This week, /discover, /for, /people) give their seats to
// gatherings people can RSVP to first, then unclaimed found listings, then low-listed Spaces.
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-4487: ${m}`); process.exit(1) }
const src = readFileSync('lib/spaces/listed-low.ts', 'utf8')
if (!/export function shelfBand\(/.test(src)) fail('there is no shelf band')
if (!/if \(!e\.host_id && !e\.host_space_id && !e\.claimed_at\) return 1/.test(src)) fail('an unclaimed found listing is not put after hosted gatherings')
if (!/\.select\('id, space_id, host_space_id, host_id, claimed_at'\)/.test(src)) fail('the shelf read does not see who hosts each row')
if (!/return \[\.\.\.rows\]\.sort\(\(a, b\) => bandOf\(band, a\.id\) - bandOf\(band, b\.id\)\)/.test(src)) fail('the shelf does not fill by band')
console.log('LIVE-4487: event shelves seat hosted gatherings first')
