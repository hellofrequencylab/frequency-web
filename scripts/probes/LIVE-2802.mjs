#!/usr/bin/env node
// LIVE-2802: /launch-your-website is stripped down for hosts (owner 2026-12-02): it leads with the host's pain, cuts the
// "What you get" grid and the builder ladder, and ends on one paid step, Founding Year pricing at /pricing, with free
// as a quiet link. Fails while the page keeps the cut sections, has no paid closer, or types a price.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
const read = (p) => readFileSync(p, 'utf8')
const body = read('components/frequency/site/pages/feature-builder/launch-your-website.tsx')
const studio = read('components/frequency/site/pages/feature-builder/launch-your-website-studio.tsx')
const step = 'components/frequency/site/pages/feature-builder/paid-step.tsx'
assert.ok(existsSync(step), 'the paid step closer is missing')
const closer = read(step)
assert.ok(/href="\/pricing"/.test(closer) && /'See Founding Year pricing'/.test(closer), 'the closer does not send hosts to Founding Year pricing')
assert.ok(/<PaidStep\b/.test(body), '/launch-your-website does not end on the paid step')
assert.ok(!/<WhatYouGet\b|<BuilderLadder\b/.test(body), '/launch-your-website still renders the cut grid or builder ladder')
assert.ok(/Instagram bio/.test(studio), '/launch-your-website does not lead with the host pain')
for (const s of [body, studio, closer]) assert.ok(!/\$\d|\d+\s?%/.test(s), '/launch-your-website types a price or a percentage')
console.log('LIVE-2802: /launch-your-website leads with the pain and ends on Founding Year pricing, no typed price')
