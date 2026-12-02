// LIVE-2820: /the-community ends on one paid step (owner 2026-12-02). Measures the consequence: the closer
// sends the member to /pricing with "Join Crew", free is only a quiet text link, no price or fee is typed
// on the page, the hero names what visitors come for, and the cut link rows and Features chips stay gone.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const src = readFileSync('components/frequency/site/pages/people/frequency-people.tsx', 'utf8')
const flat = src.replace(/\s+/g, ' ')
assert(/href=\{SITE\.pricing\}>\s*Join Crew/.test(src), '/the-community closer must send members to /pricing with "Join Crew"')
assert(/<Link href=\{SITE\.join\}>Or join free<\/Link>/.test(src), 'free must stay a quiet text link under the paid step')
assert(!/\$\d|\d+ ?%/.test(src), '/the-community must not type a price or fee; /pricing reads the catalog')
assert(/Yoga, sound baths, breathwork.*Encinitas/.test(flat), 'the hero must name what visitors come for')
assert(!/<Acts\b/.test(src) && !/folk-chips/.test(src) && !/<KeepGoing\b/.test(src), 'the link rows, Features chips and free-only band stay cut')
console.log('/the-community ends on Join Crew to /pricing, with free as a quiet link and no typed price.')
