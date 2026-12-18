// LIVE-4524: the anonymous "Arrived from outside" count (funnel.landing) records people, not renderers.
// Consequence checked: the landing is posted only after a sign of a person (tap, click, key, scroll, wheel
// or ten seconds in view), never on load, and a test pins that a page that only loads never fires.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fails = []
const src = read('components/analytics/funnel-landing.tsx')
if (!/export function onFirstHumanSign/.test(src)) fails.push('no human-sign gate')
if (!/return onFirstHumanSign\(\(\) => funnelSignal\('funnel\.landing'\)\)/.test(src)) fails.push('funnel.landing still posts on load')
if (/^\s*funnelSignal\('funnel\.landing'\)\s*$/m.test(src)) fails.push('a bare funnel.landing post is left')
if (!/HUMAN_DWELL_MS = 10_000/.test(src)) fails.push('the in-view fallback is not ten seconds')
if (!/does not fire for a page that only loads/.test(read('components/analytics/funnel-landing.test.ts'))) fails.push('no test pins that a load alone never counts')

if (fails.length) {
  console.error('LIVE-4524 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4524: funnel.landing waits for a person')
