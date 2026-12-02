// LIVE-2821: /spaces ends on one paid step for hosts (owner 2026-12-02). Measures the consequence: the closer
// sends the host to /pricing with "See Founding Year pricing", free is only a quiet text link to the Space
// builder, no price or fee is typed on the page, the hero leads with the host's pain, and the cut link rows,
// Features sheet, guides and free-only band stay gone.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const src = readFileSync('components/frequency/site/pages/spaces/frequency-spaces.tsx', 'utf8')
const flat = src.replace(/\s+/g, ' ')
assert(/href=\{SITE\.pricing\}>\s*See Founding Year pricing/.test(src), '/spaces closer must send hosts to /pricing with "See Founding Year pricing"')
assert(/<Link href=\{SITE\.createSpace\}>Or open your Space free<\/Link>/.test(src), 'free must stay a quiet text link under the paid step')
assert(!/\$\d|\d+ ?%/.test(src), '/spaces must not type a price or fee; /pricing reads the catalog')
assert(/Your schedule in one app, payments in another, your people in a group chat/.test(flat), 'the hero must lead with the host’s pain')
assert(!/<Acts\b/.test(src) && !/show-sheet/.test(src) && !/GUIDES/.test(src) && !/<KeepGoing\b/.test(src), 'the link rows, Features sheet, guides and free-only band stay cut')
console.log('/spaces ends on See Founding Year pricing to /pricing, with free as a quiet link and no typed price.')
