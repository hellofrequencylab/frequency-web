// LIVE-2828: /how-to-build-community keeps its search substance and ends on the host's one paid step (owner
// 2026-12-02). Measures the consequence on the spec the page renders: the close is "See Founding Year
// pricing" to /pricing, no price, fee or percentage is typed, the stacked second buttons are gone, the
// subtitle leads with the host's pain, and every question and FAQ answer and all three step lists remain.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const src = readFileSync('lib/page-editor/templates/how-to-build-community.ts', 'utf8')
const code = src.replace(/^\s*\/\/.*$/gm, '')
const close = code.slice(code.indexOf('close: {'))
assert(/ctaLabel: 'See Founding Year pricing',\s*ctaHref: '\/pricing'/.test(close), 'the guide must close on See Founding Year pricing to /pricing')
assert(!/\$\d|\d+ ?%|finder/i.test(code), 'the guide must not type a price or fee; /pricing reads the catalog')
assert(!/variant: 'secondary'/.test(code), 'no stacked second button rows')
assert(/subtitle:\s*'Starting a group feels huge/.test(code), 'the subtitle must lead with the host’s pain')
assert((code.match(/question: '/g) || []).length >= 7, 'every question section stays')
assert((code.match(/\bq: '/g) || []).length >= 12, 'every FAQ answer stays')
assert((code.match(/howTo: \{/g) || []).length === 3, 'all three step lists stay')
console.log('/how-to-build-community keeps its answers and closes on See Founding Year pricing with no typed price.')
