#!/usr/bin/env node
// LIVE-4363 (owner 2026-12-16 "this is monthly only", coordinator relay 23:23Z: take Yearly Crew off /upgrade too,
// leave existing subscriptions alone): the /upgrade Crew checkout always starts a monthly Crew join, whatever the
// plans' Billing period switch says. The server still knows 'annual', so yearly Crew already running is untouched.
//
//   node scripts/probes/LIVE-4363.mjs
//       checks the new truth from source.
//   node scripts/probes/LIVE-4363.mjs scripts/probes/LIVE-4362.mjs   (or live-3814-crew-once.mjs)
//       for LIVE-4362 or LIVE-3814: checks the new truth, then runs that probe and passes only if every line it fails on is one
//       this ruling retired (SUPERSEDED below). A whole wrapper chain may follow (LIVE-2754 runs
//       live-3851 -> live-3813 -> live-2754 through it).
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ')
const bad = []

const box = strip(read('components/pricing/member-pricing-box.tsx'))
if (/'annual'|yearlyFromMonthly\(crewAmount\)/.test(box)) bad.push('the /upgrade Crew checkout still sells yearly Crew')
if (!/startMembershipCheckout\(crewAmount, 'monthly'\)/.test(box)) bad.push('the /upgrade Crew checkout does not start a monthly Crew join')
if (!/startMembershipCheckout\(crewAmount, 'monthly', \{ forceHosted: true \}\)/.test(box)) bad.push('the /upgrade hosted fallback is not the same monthly join')
if (!/const crewPer = '\/mo'/.test(box)) bad.push('the /upgrade Crew price does not read per month')
const lib = read('lib/pricing/member-pricing.ts')
if (/year: `Pick what you pay\. \$\{annual\}`/.test(lib)) bad.push('the Crew rung still speaks the yearly discount when Yearly is picked')
// Running yearly Crew stays served.
if (!/period: 'monthly' \| 'annual' \| 'once'/.test(read('app/(main)/upgrade/actions.ts'))) bad.push('the server no longer knows a yearly Crew period')

if (bad.length) {
  console.error('LIVE-4363 open:\n - ' + bad.join('\n - '))
  process.exit(1)
}

// The LIVE-3814 Once or Monthly line was retired by LIVE-4362 and stays retired here, so LIVE-3814 runs through
// this wrapper too.
const SUPERSEDED = [
  /the \/upgrade Crew checkout does not start a recurring Crew join/,
  /the \/upgrade hosted fallback is not the same recurring join/,
  /the Crew checkout has no Once or Monthly choice/,
  // LIVE-2754 pinned the yearly Crew math in the box; there is no yearly Crew to price now.
  /Crew yearly in the box is not yearlyFromMonthly/,
]
// A wrapper chain prints its own header before the lines it could not retire; that header is framing too.
const FRAME = /^(\s*$|[A-Z]+-\d+ open:\s*$|[A-Z]+-\d+: .* fails on lines this (change|ruling) did not retire:\s*$)/
const chain = process.argv.slice(2)
const older = chain.join(' ')
if (chain.length) {
  for (const f of chain) {
    if (!/^scripts\/probes\/[\w.-]+\.mjs$/.test(f) || !existsSync(f)) {
      console.error(`LIVE-4363: no such probe ${f}`)
      process.exit(1)
    }
  }
  const run = spawnSync(process.execPath, chain, { encoding: 'utf8' })
  if (run.status !== 0) {
    const findings = `${run.stdout}\n${run.stderr}`
      .split('\n')
      .map((l) => l.replace(/^\s*-\s*/, '').trim())
      .filter((l) => l && !FRAME.test(l))
    const real = findings.filter((l) => !SUPERSEDED.some((re) => re.test(l)))
    if (real.length || findings.length === 0) {
      console.error(`LIVE-4363: ${older} fails on lines this ruling did not retire:\n - ${(real.length ? real : ['(no finding printed)']).join('\n - ')}`)
      process.exit(1)
    }
  }
}
console.log('LIVE-4363 holds: Crew on /upgrade is monthly only, and yearly Crew already running is untouched.')
