#!/usr/bin/env node
// LIVE-4362 (owner 2026-12-16 "this is monthly only", read for Crew as a whole): no page sells a one-time Crew
// gift. The /upgrade Crew checkout loses its Once or Monthly choice; Crew is a recurring amount there too. The gift
// checkout, its recorder and the /upgrade thank-you stay, so a gift already paid is still booked and thanked.
//
//   node scripts/probes/LIVE-4362.mjs
//       checks the new truth from source.
//   node scripts/probes/LIVE-4362.mjs scripts/probes/live-3814-crew-once.mjs
//       for LIVE-3814: checks the new truth, then runs that probe and passes only if every line it fails on is one
//       this ruling retired (SUPERSEDED below).
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ')
const bad = []

const box = strip(read('components/pricing/member-pricing-box.tsx'))
if (/'once'|crewOnce|aria-label="How often"|>\s*Once\s*</.test(box)) bad.push('the /upgrade Crew checkout still offers Once')
if (!/startMembershipCheckout\(crewAmount, yearly \? 'annual' : 'monthly'\)/.test(box)) bad.push('the /upgrade Crew checkout does not start a recurring Crew join')
if (!/startMembershipCheckout\(crewAmount, yearly \? 'annual' : 'monthly', \{ forceHosted: true \}\)/.test(box)) bad.push('the /upgrade hosted fallback is not the same recurring join')
for (const f of ['components/frequency/site/pages/pricing/crew-checkout.tsx', 'components/frequency/site/pages/pricing/frequency-pricing.tsx']) {
  if (/startMembershipCheckout\([^)]*'once'/.test(strip(read(f)))) bad.push(`${f} starts a one-time Crew gift`)
}
// Past gifts stay booked and thanked.
if (!/export async function recordCrewGiftFromSession/.test(read('lib/billing/crew-gift-checkout.ts'))) bad.push('nothing records a gift already paid')
if (!/await recordCrewGiftFromSession\(s\)/.test(read('app/api/webhooks/stripe/route.ts'))) bad.push('the webhook no longer books a paid gift')
if (!/gift === 'thanks'/.test(read('app/(main)/upgrade/page.tsx'))) bad.push('/upgrade no longer thanks a giver')
if (/\*\*Once\*\*/.test(read('content/help/membership/crew.md'))) bad.push('the Crew help article still offers Once')

if (bad.length) {
  console.error('LIVE-4362 open:\n - ' + bad.join('\n - '))
  process.exit(1)
}

const SUPERSEDED = [/the Crew checkout has no Once or Monthly choice/]
const FRAME = /^(\s*$|[A-Z]+-\d+ open:\s*$)/
const older = process.argv[2]
if (older) {
  if (!/^scripts\/probes\/[\w.-]+\.mjs$/.test(older) || !existsSync(older)) {
    console.error(`LIVE-4362: no such probe ${older}`)
    process.exit(1)
  }
  const run = spawnSync(process.execPath, [older], { encoding: 'utf8' })
  if (run.status !== 0) {
    const findings = `${run.stdout}\n${run.stderr}`
      .split('\n')
      .map((l) => l.replace(/^\s*-\s*/, '').trim())
      .filter((l) => l && !FRAME.test(l))
    const real = findings.filter((l) => !SUPERSEDED.some((re) => re.test(l)))
    if (real.length || findings.length === 0) {
      console.error(`LIVE-4362: ${older} fails on lines this ruling did not retire:\n - ${(real.length ? real : ['(no finding printed)']).join('\n - ')}`)
      process.exit(1)
    }
  }
}
console.log('LIVE-4362 holds: no page sells a one-time Crew gift, and gifts already paid stay booked.')
