import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const read = path => readFileSync(path, 'utf8')
const home = read('components/frequency/site/pages/home/frequency-home.tsx')
const copy = home
for (const retired of ['Nudges while they’re still in the room', 'Members land in their Circle', 'Recurring support that drops people into their Circle', 'Six weeks, same group', '+25 Zaps for being there']) {
  assert(!copy.includes(retired), `Home still contains an unqualified claim: ${retired}`)
}
// Owner 2026-12-02 (thread card, "Yes, update the pins"): the Event card, the Pass it on fee line and the
// Weave are cut. Home now states no fee or ticket terms; its one paid step names the plans and sends both
// readers to /pricing, which reads the catalog.
assert(!/\$\d|\d+% (fee|finder|off|take)/i.test(home), 'Home must not type a price or fee; /pricing reads the catalog')
// LIVE-3641 (owner 2026-12-11, "pricing is clear"): the closer states Business and the Founding Year in the shared plain line.
assert(/FOUNDING_YEAR_PLAIN_LINE/.test(home), 'Home closer must state that selling starts at Business')
assert(/href=\{SITE\.pricing\}>\s*\{beta \? 'See Founding Year pricing' : 'See Business pricing'\}/.test(home) && /href=\{SITE\.pricing\}>\s*Join Crew/.test(home), 'Home closer must send both readers to /pricing')
assert(!/sign-up steps/.test(home), 'Home no longer states a sign-up step count (the Join interface owns it)')
console.log('Home payment, membership, attendance and sign-up qualifications pass.')
