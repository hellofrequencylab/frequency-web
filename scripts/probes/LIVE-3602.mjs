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
if (!/April 1, 2027 to March 31, 2028/.test(help)) bad.push('the help article does not state the paid year')
if (!/15-minute setup call/.test(help)) bad.push('the help article does not state the setup call')
if (!/Pay before February 4 Pacific/.test(help) || !/February 4 through March 31 Pacific for the recordings and a seat in the next live run/.test(help)) bad.push('the help article must describe both stages')
if (!/full refund any time before April 1, 2027/i.test(help)) bad.push('the help article does not state the refund')

for (const path of ['content/help/spaces/get-paid.md', 'content/help/spaces/plans-and-pricing.md']) {
  const terms = read(path)
  if (!terms.includes("no finder's fee on any sale through March 31, 2028")) bad.push(path + ' needs the full paid year benefit')
  if (!terms.includes('February 1, 2027')) bad.push(path + ' needs the independent processing date')
}

if (bad.length) {
  console.error(`LIVE-3602 FAIL:\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-3602 ok: /offer has no seat counter and the help article states the Founding Year terms.')
