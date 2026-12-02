#!/usr/bin/env node
// LIVE-2801: /launch-your-business is stripped down for hosts (owner 2026-12-02): the hero names who it is for and
// their pain, the Day one tool grid and the Free to operate band are cut, and the page ends on one paid step,
// Founding Year pricing at /pricing, with free as a quiet link. Fails while the cut sections render, the closer is
// the old free-only call, or the page types a price.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
const read = (p) => readFileSync(p, 'utf8')
const route = read('app/(marketing)/launch-your-business/page.tsx')
const sections = read('components/frequency/site/pages/create-space/create-space-sections.tsx')
const studio = read('components/frequency/site/pages/create-space/create-space-studio.tsx')
const step = 'components/frequency/site/pages/feature-builder/paid-step.tsx'
assert.ok(existsSync(step), 'the paid step closer is missing')
const closer = read(step)
assert.ok(/href="\/pricing"/.test(closer) && /'See Founding Year pricing'/.test(closer), 'the closer does not send hosts to Founding Year pricing')
assert.ok(!/<DayOne\b|<FreeToOperate\b/.test(route), '/launch-your-business still renders the Day one grid or the Free to operate band')
assert.ok(/<PaidStep\b/.test(sections) && /<Closing \/>/.test(route), '/launch-your-business does not end on the paid step')
assert.ok(/For coaches, healers, studios and hosts in North County/.test(studio), 'the hero does not say who the page is for')
for (const s of [route, sections, closer]) assert.ok(!/\$\d|\d+\s?%/.test(s), '/launch-your-business types a price or a percentage')
console.log('LIVE-2801: /launch-your-business names its reader, cuts the grid and band, and ends on Founding Year pricing')
