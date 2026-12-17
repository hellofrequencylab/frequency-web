// LIVE-4486 probe: the Thursday "This week" email fills its 8 seats with gatherings people can RSVP to
// first, then found listings, then low-listed Spaces, instead of the earliest 8 dates.
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-4486: ${m}`); process.exit(1) }
const pure = readFileSync('lib/this-week.ts', 'utf8')
if (!/seat_rank\?: number \| null/.test(pure)) fail('the email row carries no seat rank')
if (!/\.sort\(\(a, b\) => rank\(a\) - rank\(b\)/.test(pure)) fail('a region still takes its earliest dates, not its hosted ones first')
const reads = readFileSync('lib/this-week-reads.ts', 'utf8')
if (!/seat_rank: thisWeekSeatRank\(/.test(reads)) fail('the read does not rank hosted, found and low-listed rows')
if (!/if \(!e\.host_id && !e\.host_space_id && !e\.claimed_at\) return 1/.test(reads)) fail('an unclaimed found listing is not ranked after hosted gatherings')
console.log('LIVE-4486: the Thursday email seats hosted gatherings first')
