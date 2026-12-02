// LIVE-2830: /friendship-as-an-adult keeps its search substance and ends on one paid step (owner
// 2026-12-02). Measures the consequence on the spec the page renders: the close is "Join Crew" to /pricing,
// no price, fee or percentage is typed, the stacked second buttons are gone, the copy drops "room" imagery,
// North County is named, and every question, step list, the reconnect HowTo and every FAQ answer remain.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const src = readFileSync('lib/page-editor/templates/friendship-as-an-adult.ts', 'utf8')
const code = src.replace(/^\s*\/\/.*$/gm, '')
const close = code.slice(code.indexOf('close: {'))
assert(/ctaLabel: 'Join Crew',\s*ctaHref: '\/pricing'/.test(close), 'the guide must close on Join Crew to /pricing')
assert(!/\$\d|\d+ ?%/.test(code), 'the guide must not type a price or fee; /pricing reads the catalog')
assert(!/variant: 'secondary'/.test(code), 'no stacked second button rows')
assert((code.match(/ctaLabel: '/g) || []).length === 1, 'only the close carries a button besides the hero')
assert(!/\brooms?\b/i.test(code), 'no room imagery in the copy')
assert(/North County/.test(code), 'the guide names North County')
assert((code.match(/question: '/g) || []).length >= 7, 'every question section stays')
assert((code.match(/\bq: '/g) || []).length >= 11, 'every FAQ answer stays')
assert((code.match(/howTo: \{/g) || []).length === 1, 'the reconnect HowTo stays')
assert((code.match(/steps: \[/g) || []).length === 3, 'both step lists and the HowTo steps stay')
console.log('/friendship-as-an-adult keeps its answers and closes on Join Crew with no typed price.')
