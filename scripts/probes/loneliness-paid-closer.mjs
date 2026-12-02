// LIVE-2827: /loneliness keeps its search substance and ends on one paid step (owner 2026-12-02). Measures
// the consequence on the spec the page renders (no published document exists): the close is "Join Crew" to
// /pricing, no price, fee or percentage is typed, the pricing aside and the stacked second buttons are gone,
// the help beat names North County, and every question, step and FAQ answer the search reader came for is
// still there.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const src = readFileSync('lib/page-editor/templates/loneliness.ts', 'utf8')
const code = src.replace(/^\s*\/\/.*$/gm, '')
const close = code.slice(code.indexOf('close: {'))
assert(/ctaLabel: 'Join Crew',\s*ctaHref: '\/pricing'/.test(close), '/loneliness must close on Join Crew to /pricing')
assert(!/\$\d|\d+ ?%|cut of your|finder/i.test(code), '/loneliness must not type a price or fee; /pricing reads the catalog')
assert(!/variant: 'secondary'/.test(code), 'no stacked second button rows')
assert(/North County/.test(code), 'the help beat names North County')
assert(!/how full the room is/.test(code), 'room imagery stays gone')
assert((code.match(/question: '/g) || []).length >= 8, 'every question section stays')
assert((code.match(/\bq: '/g) || []).length >= 12, 'every FAQ answer stays')
console.log('/loneliness keeps its questions, steps and FAQ, and closes on Join Crew to /pricing with no typed price.')
