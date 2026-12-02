// LIVE-2824: /north-county-san-diego ends on one paid step (owner 2026-12-02). Measures the consequence: the
// closer sends the visitor to /pricing with "Join Crew", free is only a quiet text link, no price or fee is
// typed, the hero lede names what locals come for and gives one door to this week plus a host door, and
// the free-only Keep going band stays gone.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const src = readFileSync('components/frequency/site/pages/north-county/frequency-north-county.tsx', 'utf8')
const copy = readFileSync('lib/marketing/north-county.ts', 'utf8')
assert(/href=\{SITE\.pricing\}>\s*Join Crew/.test(src), 'the closer must send visitors to /pricing with "Join Crew"')
assert(/<Link href=\{SITE\.join\}>Or join free<\/Link>/.test(src), 'free must stay a quiet text link under the paid step')
assert(!/\$\d|\d+ ?%/.test(src + copy), 'the page must not type a price or fee; /pricing reads the catalog')
assert(/NORTH_COUNTY_LEDE = `Yoga[^`]*sound baths[^`]*breathwork/.test(copy), 'the lede must name what locals come for')
assert(/href="\/discover\/events">\s*See what’s happening/.test(src) && /href=\{SITE\.spaces\}>\s*I host a class or circle/.test(src), 'the hero must carry this week’s door and a quiet host door')
assert(!/<KeepGoing\b/.test(src), 'the free-only band stays gone')
console.log('/north-county-san-diego ends on Join Crew to /pricing, with free as a quiet link and no typed price.')
