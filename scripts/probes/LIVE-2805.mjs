#!/usr/bin/env node
// LIVE-2805: /features is stripped down for hosts (owner 2026-12-02): the hero names who it is for and their pain,
// the Spaces half comes first, the plans note row and the Pass it on job are cut, and the closing band is one paid
// step, Founding Year pricing at /pricing, with free as a quiet link. Fails while the page still opens on the people
// half, keeps the free-only closer, or types a price.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = (p) => readFileSync(p, 'utf8')
const page = read('components/frequency/site/pages/features/frequency-features.tsx')
const data = read('components/frequency/site/pages/features/features-data.ts')
const kg = read('components/frequency/site/shell/keep-going.tsx')
const spaces = page.indexOf('<HalfSection half={SPACES}')
assert.ok(/For teachers, healers and hosts in North County/.test(page), '/features does not say who it is for')
assert.ok(spaces >= 0 && spaces < page.indexOf('<HalfSection half={PEOPLE}'), '/features does not lead with the Spaces half')
assert.ok(/primary=\{\{ href: SITE\.pricing, label: 'See Founding Year pricing' \}\}/.test(page), '/features does not end on Founding Year pricing')
assert.ok(/quiet=\{\{ href: SITE\.createSpace/.test(page) && /quiet\?: KeepGoingAction/.test(kg), 'the free path is not a quiet link under the paid step')
assert.ok(!/Ready to pick a plan\?|Free for Spaces until you charge/.test(page), '/features keeps the cut plans row or the free-only closer')
assert.ok(!/title: 'Pass it on'/.test(data), '/features keeps the Pass it on job')
for (const s of [page, data]) assert.ok(!/\$\d|\d+\s?%/.test(s), '/features types a price or a percentage')
console.log('LIVE-2805: /features names its reader, leads with hosts, and ends on Founding Year pricing')
