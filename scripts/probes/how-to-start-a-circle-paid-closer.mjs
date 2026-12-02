// LIVE-2829: /how-to-start-a-circle keeps its search substance and ends on the one paid step that lets a
// reader host a Circle (owner 2026-12-02). Measures the consequence on the spec the page renders: the close
// is "Join Crew" to /pricing, no price, fee or percentage is typed, the "never take a cut" line and the
// stacked second buttons are gone, the copy drops "room" imagery, and every question, step and FAQ remains.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const src = readFileSync('lib/page-editor/templates/how-to-start-a-circle.ts', 'utf8')
const code = src.replace(/^\s*\/\/.*$/gm, '')
const close = code.slice(code.indexOf('close: {'))
assert(/ctaLabel: 'Join Crew',\s*ctaHref: '\/pricing'/.test(close), 'the guide must close on Join Crew to /pricing')
assert(!/\$\d|\d+ ?%|cut of your|one honest price/i.test(code), 'the guide must not type a price or fee; /pricing reads the catalog')
assert(!/variant: 'secondary'/.test(code), 'no stacked second button rows')
assert(!/ctaLabel: 'See how the community works'/.test(code), 'the media beat carries no second button')
const copy = code.replace(/ROOM_IMAGE/g, '')
assert(!/\broom\b/i.test(copy), 'no room imagery in the copy')
assert((code.match(/question: '/g) || []).length >= 5, 'every question section stays')
assert((code.match(/\bq: '/g) || []).length >= 7, 'every FAQ answer stays')
assert((code.match(/\bname: '/g) || []).length >= 6, 'the HowTo and its five steps stay')
console.log('/how-to-start-a-circle keeps its answers and closes on Join Crew with no typed price.')
