#!/usr/bin/env node
// LIVE-2808: /vs and /vs/<tool> are stripped down for hosts (owner 2026-12-02): the hub's lede names who it is for,
// each hero keeps one button, the detail page's "Where to start" band is cut, the room imagery is gone, and both pages
// end on one paid step, Founding Year pricing at /pricing, with the free Space as a quiet link. Fails while the hub
// says nothing about who it is for, the cut band or the room lines come back, a closer is free-first, or a price is typed.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = (p) => readFileSync(p, 'utf8')
const page = read('components/frequency/site/pages/funnel/frequency-compare.tsx')
const data = read('lib/marketing/comparisons.ts')
const route = read('app/(marketing)/vs/page.tsx')
const code = page.replace(/^\s*\/\/.*$/gm, '')
assert.ok(/teachers, healers and hosts in North\s+County/.test(page), '/vs does not say who it is for')
assert.ok(/teachers, healers and hosts in North County/.test(route), 'the /vs description does not match the visible lede')
assert.ok(!/Where to start/.test(code), '/vs/<tool> still renders the "Where to start" band')
assert.ok(!/standing room/i.test(code) && !/standing room/i.test(data), 'the room imagery is back on /vs')
const closers = code.match(/<KeepGoing[\s\S]*?\/>/g) ?? []
assert.equal(closers.length, 2, 'expected one closer on the hub and one on each detail page')
for (const c of closers) {
  assert.ok(/primary=\{\{ href: '\/pricing', label: 'See Founding Year pricing' \}\}/.test(c), 'a /vs closer is not the Founding Year step')
  assert.ok(/quiet=\{\{/.test(c) && !/secondary=/.test(c), 'a /vs closer does not keep free as a quiet link')
}
// LIVE-3641: the date now rides in the shared plain Founding Year line, read off FOUNDING_YEAR.
assert.ok(/FOUNDING_YEAR_PLAIN_LINE/.test(page), 'the Founding date is typed instead of read from launch-dates')
assert.ok(!/\$\d|\d+\s?%\s+(fee|on|off|take)\b|0%/.test(code), '/vs types a price or a percentage')
console.log('LIVE-2808: /vs names its readers, drops the room lines and the Where to start band, and ends on Founding Year pricing')
