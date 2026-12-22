#!/usr/bin/env node
// LIVE-3602 (owner cards 2026-12-11, offer audit; Daniel "is all the pricing updated"): the signed-in /offer page
// drops the running Founder seat count the way /pricing did, and the Founding Year help article states the paid year,
// the setup call, the two-stage workshop and the refund. Fails on the tree before: /offer showed "N of 150" and the
// help article named none of the four.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []
const offer = read('app/(main)/offer/page.tsx')
const help = read('content/help/spaces/beta-pricing.md')

if (/Seats taken by Founders|`\$\{shown\} of \$\{cap\}`|\$\{left\} left\./.test(offer)) bad.push('/offer still shows a running Founder seat count')
if (!/February 1, 2027 to January 31, 2028/.test(help)) bad.push('the help article does not state the paid year')
if (!/15-minute setup call/.test(help)) bad.push('the help article does not state the setup call')
// LIVE-4611 folded the January recordings stage into one live run (pay by January 31, live from February 4).
if (!/recordings and a seat in the next live run|a seat in the live run[^\n]*when you pay by January 31/.test(help)) bad.push('the help article does not state the workshop stage')
if (!/full refund any time before February 1, 2027/i.test(help)) bad.push('the help article does not state the refund')

if (bad.length) {
  console.error(`LIVE-3602 FAIL:\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-3602 ok: /offer has no seat counter and the help article states the Founding Year terms.')
