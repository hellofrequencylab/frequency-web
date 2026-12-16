#!/usr/bin/env node
// LIVE-4220 (owner card 2026-12-16, "Pay first, hide the free card", after the buy path audit): while the Founding
// Year is on sale, /pricing sells one thing. The seat button leads the hero and the closer with the free walkthrough
// second, and the Business card sells the Founding Year in both periods: no "$0, free until February 1" deal and no
// "Start Business free" button beside the $441 offer. The free door stays open from the header and the /for doors.
//
// Run with no argument: checks the page. Run with an older probe: passes when that probe passes, or when every line
// it fails on is one this ruling retired (SUPERSEDED below).
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const page = readFileSync('components/frequency/site/pages/pricing/frequency-pricing.tsx', 'utf8')
const bad = []
if (/Start Business free/.test(page)) bad.push('/pricing still offers "Start Business free" beside the Founding Year')
if (/tag: 'Business, free until February 1'|price: '\$0'/.test(page)) bad.push('the Business card still shows the $0 monthly deal')
if (!/view\.deal!\.month = yearDeal/.test(page) || !/view\.cta = view\.ctaYear/.test(page)) bad.push('the Business card does not sell the Founding Year in both periods')
const ctas = page.slice(page.indexOf('<div className="ctas">'), page.indexOf('<div className="ctas">') + 700)
if (!/\{founding \? \(\s*<>\s*<Link className="btn fq-iri-btn" href=\{CLAIM_HREF\.business\}>/.test(ctas)) bad.push('the /pricing hero does not lead with the Founding Year seat button')
if (!/primary=\{\{ href: CLAIM_HREF\.business, label: 'Claim a Founding Year seat' \}\}\s*secondary=\{\{ href: CREATOR_CALL_URL, label: CREATOR_CALL_LABEL \}\}/.test(page)) bad.push('the /pricing closer does not lead with the Founding Year seat button')
if (!/<a className="btn fq-iri-btn" href=\{CREATOR_CALL_URL\}>/.test(page)) bad.push('with no Founding Year on sale the walkthrough no longer leads')
if (bad.length) {
  console.error('LIVE-4220 open:\n - ' + bad.join('\n - '))
  process.exit(1)
}

// Lines the 2026-12-16 ruling retired: the monthly "$0" tag (LIVE-3047 read it as the marked price; the Founding Year
// tag still marks it), /pricing stating the monthly Founding Business offer (LIVE-2952; the offer itself, its
// checkout and the plan box are unchanged) and the walkthrough leading /pricing while a Founding Year is on sale (LIVE-3218).
const SUPERSEDED = [
  /the Founding price is not marked/, // LIVE-3047
  /^\/pricing does not state the Founding Business$/, // LIVE-2952
  /the \/pricing hero does not lead with the walkthrough/, // LIVE-3218
  /the \/pricing closer does not lead with the walkthrough/, // LIVE-3218
]
const FRAME =
  /^(\s*$|\s*at |node:|\s*\^|\}|Node\.js|AssertionError|.*fails on lines this ruling did not retire:\s*$|[A-Z]+-\d+[^:]*(FAIL|failed|failing|open|fails|FAILED)\b.*:?\s*$)/
const args = process.argv.slice(2)
if (args.length) {
  for (const a of args) {
    if (!/^scripts\/probes\/[\w.-]+\.mjs$/.test(a) || !existsSync(a)) {
      console.error(`LIVE-4220: no such probe ${a}`)
      process.exit(1)
    }
  }
  const run = spawnSync(process.execPath, args, { encoding: 'utf8' })
  if (run.status !== 0) {
    const lines = `${run.stdout}\n${run.stderr}`.split('\n').map((l) => l.replace(/^\s*[-✗•]\s*/, '').replace(/^[A-Z]+-[\w]+: /, '').trim())
    const findings = lines.filter((l) => l && !FRAME.test(l) && !/^[A-Z]+-[\w]+ (ok|holds)\b/.test(l))
    const real = findings.filter((l) => !SUPERSEDED.some((re) => re.test(l)))
    if (real.length || !findings.length) {
      console.error(`LIVE-4220: ${args.join(' ')} fails on lines this ruling did not retire:\n - ${(real.length ? real : ['(no finding printed)']).join('\n - ')}`)
      process.exit(1)
    }
  }
  console.log(run.status === 0 ? `LIVE-4220 holds, and ${args.join(' ')} passes.` : `LIVE-4220 holds, and ${args.join(' ')} fails only on lines the pay-first ruling retired.`)
} else {
  console.log('LIVE-4220 holds: the Founding Year leads /pricing and the Business card sells only the Year while it is on sale.')
}
