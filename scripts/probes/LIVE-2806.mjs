#!/usr/bin/env node
// LIVE-2806: /for and the /for/<niche> doors are stripped down for hosts (owner 2026-12-02). The index names who
// it is for, drops the jump row and ends on Founding Year pricing; the door template cuts the Features grid, the
// loop, the interlude, the founder note and the newsletter door and ends on one paid step; the priority doors' hero
// lines lead with that niche's pain. Fails while any of that is undone or a price is typed in the templates.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = (p) => readFileSync(p, 'utf8')
const index = read('components/frequency/site/pages/funnel/frequency-for-index.tsx')
const door = read('components/frequency/site/pages/funnel/niche/niche-door.tsx')
const config = read('lib/marketing/funnel-config.ts')

assert.ok(/Coaches, healers, studios, hosts and venues in North County/.test(index), '/for does not say who it is for')
assert.ok(!/className="fo-jump"/.test(index), '/for keeps the jump-link row')
assert.ok(/primary=\{\{ href: ROUTES\.pricing, label: 'See Founding Year pricing' \}\}/.test(index) && /quiet=\{\{ href: ROUTES\.createSpace/.test(index), '/for does not end on Founding Year pricing with free as a quiet link')

for (const cut of ['04 Features', '06 How people come back', '06b Interlude', '09 Founder note', 'NicheGuideForm']) {
  assert.ok(!door.includes(cut), `the door still renders ${cut}`)
}
assert.ok(/href=\{SITE\.pricing\}>\s*\{PAID_STEP_CTA\}/.test(door), 'the door does not end on Founding Year pricing')
assert.ok(/Or open your Space free/.test(door), 'the door has no quiet free link')

// The priority doors lead with their niche's pain.
const pains = {
  'coaches-and-healers': 'Bookings in one app, Venmo in another',
  studios: 'Schedule on Instagram, payments at the desk',
  venues: 'Every group that uses your space books by text?',
  'event-hosts': 'Posting everywhere and still guessing who will show?',
  networks: 'Every chapter in its own group chat?',
  nonprofits: 'Supporters come to the event, then you lose touch',
}
for (const [slug, line] of Object.entries(pains)) {
  const at = config.indexOf(`slug: '${slug}'`)
  assert.ok(at > 0 && config.slice(at, at + 1500).includes(line), `${slug} does not lead with its pain`)
}
// Layout widths ('86%') are not prices; a typed price or fee is.
for (const s of [index, door]) assert.ok(!/\$\d|\d+\s?%\s+(fee|finder|off|take|on)\b/i.test(s), 'a /for template types a price or a fee')
console.log('LIVE-2806: /for and the doors name their reader, lead with the niche pain and end on Founding Year pricing')
